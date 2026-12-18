import { validInviteTarget } from '@/lib/school-identity';
import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseAdmin } from '@/lib/supabase-admin';
import { createClerkClient } from '@clerk/nextjs/server';
import { isClerkAPIResponseError } from '@clerk/nextjs/errors';
import { rateLimitShared } from '@/lib/rate-limit';
import { escapeLikePattern } from '@/lib/postgrest';
import { createSignInTicket } from '@/lib/sign-in-ticket';
import { isPlatformOwnerEmail } from '@/lib/school-approval';
import { moveUserLinks } from '@/lib/platform/user-links';

type ClerkClient = ReturnType<typeof createClerkClient>;

/**
 * A ticket that signs the user straight in, so activating isn't followed by a
 * second login — which, on a device Clerk hasn't seen, would email a code to
 * an inbox that usually doesn't exist. Best effort: without one, the page
 * falls back to sending them to /login.
 */
async function ticketFor(clerk: ClerkClient, userId: string): Promise<string | null> {
    try {
        return await createSignInTicket(clerk, userId);
    } catch (err) {
        console.error('[activate] Failed to create sign-in ticket:', err);
        return null;
    }
}

export async function POST(request: NextRequest) {
    try {
        // Unauthenticated endpoint: throttle invite-code guessing per IP
        const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
        const limit = await rateLimitShared(`activate:${ip}`, { maxRequests: 10, windowMs: 60_000 });
        if (!limit) {
            return NextResponse.json(
                { error: 'Too many attempts. Please wait a minute and try again.' },
                { status: 429 }
            );
        }

        const body = await request.json();
        const { code, password, email, username: customUsername, verify_only } = body;

        if (!code?.trim()) {
            return NextResponse.json({ error: 'Invite code is required.' }, { status: 400 });
        }

        const supabaseAdmin = createSupabaseAdmin();

        // 1. Look up the invite code
        const { data: invite, error: inviteError } = await supabaseAdmin
            .from('invite_codes')
            .select('*')
            .eq('code', code.trim().toUpperCase())
            .maybeSingle();

        if (inviteError || !invite) {
            return NextResponse.json({ error: 'Invalid invite code. Please check and try again.' }, { status: 404 });
        }

        if (invite.is_used) {
            return NextResponse.json({ error: 'This invite code has already been used.' }, { status: 400 });
        }

        if (new Date(invite.expires_at) < new Date()) {
            return NextResponse.json({ error: 'This invite code has expired. Please ask your admin for a new one.' }, { status: 400 });
        }

        // 2. Get the user associated with this invite code
        const { data: user, error: userError } = await supabaseAdmin
            .from('users')
            .select('id, first_name, last_name, username, email, role, school_id, is_active, phone, job_title')
            .eq('id', invite.user_id)
            .maybeSingle();

        if (userError || !user) {
            return NextResponse.json({ error: 'User account not found. Contact your administrator.' }, { status: 404 });
        }

        if (!validInviteTarget(invite, user, true)) {
            return NextResponse.json({ error: 'This code no longer matches the account. Ask your school for a new code. Use password reset for an existing login.' }, { status: 409 });
        }

        const clerkClient = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

        // Admin "Reset password" generates invite codes that point at an
        // ALREADY-ACTIVATED account (its users.id is its Clerk user ID). For
        // those the code must set a new password on the existing Clerk user —
        // creating a second Clerk account would be rejected as a duplicate
        // username/email, making reset codes unusable.
        // A failed provider lookup must never turn a reset into a new account.
        const existingClerkUser = user.id.startsWith('user_');

        // ── STEP 1: Verify only — return user info for the form ──
        if (verify_only) {
            return NextResponse.json({
                success: true,
                username: user.username,
                name: `${user.first_name} ${user.last_name}`,
                role: user.role,
                reset: !!existingClerkUser
            });
        }

        // ── STEP 2: Full activation ──
        if (!password || password.length < 8) {
            return NextResponse.json({ error: 'Password must be at least 8 characters long.' }, { status: 400 });
        }

        // Use custom username if provided, otherwise keep the generated one
        const finalUsername = customUsername?.trim() || user.username || '';

        // Validate username format
        if (finalUsername.length < 3) {
            return NextResponse.json({ error: 'Username must be at least 3 characters.' }, { status: 400 });
        }
        if (/[^a-zA-Z0-9._-]/.test(finalUsername)) {
            return NextResponse.json({ error: 'Username can only contain letters, numbers, dots, dashes, and underscores.' }, { status: 400 });
        }

        // If username was changed, check it's not taken
        if (finalUsername !== user.username) {
            const { data: existingUser, error: lookupError } = await supabaseAdmin
                .from('users')
                .select('id')
                .ilike('username', escapeLikePattern(finalUsername))
                .neq('id', user.id)
                .maybeSingle();

            if (lookupError) throw lookupError;
            if (existingUser) {
                return NextResponse.json({ error: 'That sign-in username is in use. Keep the suggested username or add digits. Your real name can stay the same.' }, { status: 409 });
            }
        }

        // ── Password reset for an existing account ──
        if (existingClerkUser) {
            try {
                await clerkClient.users.updateUser(user.id, {
                    password,
                    ...(finalUsername !== user.username ? { username: finalUsername } : {}),
                });
            } catch (clerkErr) {
                console.error('Clerk password reset error:', clerkErr);
                const msg = (clerkErr as { errors?: { message?: string }[] })?.errors?.[0]?.message
                    || 'Failed to update the password. Please try a different one.';
                return NextResponse.json({ error: msg }, { status: 400 });
            }

            if (finalUsername !== user.username) {
                await supabaseAdmin.from('users').update({ username: finalUsername }).eq('id', user.id);
            }

            await supabaseAdmin.from('invite_codes').update({
                is_used: true,
                used_at: new Date().toISOString()
            }).eq('id', invite.id);

            return NextResponse.json({
                success: true,
                message: 'Password updated successfully!',
                username: finalUsername,
                role: user.role,
                reset: true,
                ticket: await ticketFor(clerkClient, user.id),
            });
        }

        // ── First-time activation ──
        const userEmail = email?.trim() || user.email;
        if (email?.trim() && (userEmail.toLowerCase().endsWith('.local'))) {
            return NextResponse.json({ error: 'Enter your real email address or leave it blank.' }, { status: 400 });
        }
        // An address typed here is never proven; the platform owner's must not be claimable.
        if (isPlatformOwnerEmail(userEmail)) {
            return NextResponse.json({ error: 'That email address can’t be used here. Use your own email, or leave it empty.' }, { status: 400 });
        }

        // 4. Create the Clerk account with the user's chosen password and username
        let clerkUserId: string;
        try {
            const clerkUser = await clerkClient.users.createUser({
                username: finalUsername,
                emailAddress: [userEmail],
                password: password,
                firstName: user.first_name,
                lastName: user.last_name,
                publicMetadata: {
                    role: user.role,
                    school_id: user.school_id
                }
            });
            clerkUserId = clerkUser.id;
        } catch (clerkErr) {
            console.error('Clerk activation error:', clerkErr);
            const msg = (isClerkAPIResponseError(clerkErr) && clerkErr.errors[0]?.message)
                || 'Failed to create account. Try a different password or username.';
            return NextResponse.json({ error: msg }, { status: 400 });
        }

        // 5. Link the database records to the new Clerk account.
        //
        // ORDERING MATTERS: students.id / class_teachers.user_id /
        // subject_teachers.user_id all REFERENCE users(id) ON DELETE CASCADE.
        // The new users row must exist BEFORE the id-swaps (or the FK rejects
        // them silently), every swap must be verified BEFORE the old pending
        // row is deleted (or the delete cascades over the linked record), and
        // the invite code is only burnt once the account is fully linked — so
        // any failure leaves the code reusable instead of stranding the user.
        const oldUserId = user.id;

        // Undo a half-finished activation so the same code can be retried.
        // The Clerk account is the part that used to be left behind: it holds
        // the chosen username, so every retry then failed as "username taken"
        // and the invite code was dead.
        const rollback = async (step: 'staged' | 'linked') => {
            if (step === 'linked') {
                // Move any teacher rows that did swap back onto the pending
                // user before removing the new row (the FK cascades).
                await supabaseAdmin.from('class_teachers').update({ user_id: oldUserId }).eq('user_id', clerkUserId);
                await supabaseAdmin.from('subject_teachers').update({ user_id: oldUserId }).eq('user_id', clerkUserId);
                await moveUserLinks(clerkUserId, oldUserId);
                await supabaseAdmin.from('users').delete().eq('id', clerkUserId);
            }
            await supabaseAdmin.from('users').update({ email: user.email, username: user.username }).eq('id', oldUserId);
            await clerkClient.users.deleteUser(clerkUserId).catch(err =>
                console.error('[activate] rollback: failed to delete Clerk user', clerkUserId, err));
        };

        // Free the unique email/username held by the pending row so the new
        // row can be inserted while the old one still exists.
        const { error: renameErr } = await supabaseAdmin.from('users').update({
            email: `pending+${oldUserId}@migrating.local`,
            username: null
        }).eq('id', oldUserId);

        if (renameErr) {
            console.error('[activate] Failed to stage pending row:', renameErr);
            await rollback('staged');
            return NextResponse.json({ error: 'Activation failed. Please try again or contact your administrator.' }, { status: 500 });
        }

        // Upsert: a users row may already exist for this Clerk ID (e.g.
        // auto-created by /api/auth/me) — overwrite it with the real details.
        const { error: upsertErr } = await supabaseAdmin.from('users').upsert({
            id: clerkUserId,
            first_name: user.first_name,
            last_name: user.last_name,
            phone: user.phone,
            job_title: user.job_title,
            email: userEmail,
            username: finalUsername,
            role: user.role,
            school_id: user.school_id,
            is_active: true
        }, { onConflict: 'id' });

        if (upsertErr) {
            console.error('[activate] Failed to create user record:', upsertErr);
            // Restore the pending row so the invite can be retried
            await rollback('staged');
            return NextResponse.json({ error: 'Account created but failed to update records. Contact your administrator.' }, { status: 500 });
        }

        // Swap FK references over to the new users row, verifying each swap.
        if (user.role === 'STUDENT') {
            const { data: swapped, error: swapErr } = await supabaseAdmin
                .from('students')
                .update({ id: clerkUserId })
                .eq('id', oldUserId)
                .select('id');

            if (swapErr || !swapped || swapped.length === 0) {
                console.error('[activate] students id-swap failed', { oldUserId, clerkUserId, swapErr });
                await rollback('linked');
                return NextResponse.json({ error: 'Failed to link your student record. Please contact your school admin.' }, { status: 500 });
            }
        } else {
            const { error: ctErr } = await supabaseAdmin.from('class_teachers').update({ user_id: clerkUserId }).eq('user_id', oldUserId);
            const { error: stErr } = await supabaseAdmin.from('subject_teachers').update({ user_id: clerkUserId }).eq('user_id', oldUserId);
            if (ctErr || stErr) {
                console.error('[activate] teacher assignment swap failed', { oldUserId, clerkUserId, ctErr, stErr });
                await rollback('linked');
                return NextResponse.json({ error: 'Failed to link your teaching assignments. Please contact your school admin.' }, { status: 500 });
            }
        }

        // Duties, parent links and driver links given before activation.
        const linkErr = await moveUserLinks(oldUserId, clerkUserId);
        if (linkErr) {
            console.error('[activate] user link swap failed', { oldUserId, clerkUserId, linkErr });
            await rollback('linked');
            return NextResponse.json({ error: 'Failed to link your school records. Please contact your school admin.' }, { status: 500 });
        }

        // Everything is linked — only now burn the invite code and drop the
        // pending row (its cascade has nothing left to destroy).
        await supabaseAdmin.from('invite_codes').update({
            user_id: clerkUserId,
            is_used: true,
            used_at: new Date().toISOString()
        }).eq('id', invite.id);

        await supabaseAdmin.from('users').delete().eq('id', oldUserId);

        return NextResponse.json({
            success: true,
            message: 'Account activated successfully!',
            username: finalUsername,
            role: user.role,
            ticket: await ticketFor(clerkClient, clerkUserId),
        });

    } catch (err: unknown) {
        console.error('Activation error:', err);
        return NextResponse.json({ error: 'Activation failed. Please try again or contact your administrator.' }, { status: 500 });
    }
}
