import { canJoinSchool, validInviteTarget } from '@/lib/school-identity';
import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseAdmin } from '@/lib/supabase-admin';
import { auth, createClerkClient } from '@clerk/nextjs/server';
import { rateLimitShared } from '@/lib/rate-limit';
import { moveUserLinks } from '@/lib/platform/user-links';

export async function POST(request: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    // Invite codes are six characters, so an unthrottled endpoint lets a
    // signed-up account guess its way into a school. Same limit as the
    // other code-redeeming routes (activate, activate-google).
    const limit = await rateLimitShared(`join:${userId}`, { maxRequests: 10, windowMs: 60_000 });
    if (!limit) {
      return NextResponse.json({ error: 'Too many attempts. Please wait a minute and try again.' }, { status: 429 });
    }

    const body = await request.json();
    const { inviteCode } = body;

    if (!inviteCode) {
      return NextResponse.json({ error: 'Invite code is required' }, { status: 400 });
    }

    const supabaseAdmin = createSupabaseAdmin();

    // 1. Verify current user exists and is PENDING
    const { data: currentUser, error: currentUserError } = await supabaseAdmin
      .from('users')
      .select('id, role, school_id, is_active')
      .eq('id', userId)
      .maybeSingle();

    if (currentUserError || !currentUser || currentUser.role !== 'PENDING') {
      return NextResponse.json({ error: 'This account is already set up. Sign out and use the login intended for this invitation.' }, { status: 403 });
    }

    // 2. Look up the invite code in the new invite_codes table
    const { data: invite, error: inviteError } = await supabaseAdmin
        .from('invite_codes')
        .select('*')
        .eq('code', inviteCode.trim().toUpperCase())
        .maybeSingle();

    if (inviteError || !invite) {
        return NextResponse.json({ error: 'Invalid invite code. Please check and try again.' }, { status: 404 });
    }

    if (invite.is_used) {
        return NextResponse.json({ error: 'This invite code has already been used.' }, { status: 400 });
    }

    if (new Date(invite.expires_at) < new Date()) {
        return NextResponse.json({ error: 'This invite code has expired.' }, { status: 400 });
    }

    // 3. Get the pending user record created by the admin
    const { data: pendingUser, error: pendingUserError } = await supabaseAdmin
        .from('users')
        .select('id, first_name, last_name, username, email, role, school_id, is_active, phone, job_title')
        .eq('id', invite.user_id)
        .maybeSingle();

    if (pendingUserError || !pendingUser) {
        return NextResponse.json({ error: 'User account not found for this invite code.' }, { status: 404 });
    }

    if (!validInviteTarget(invite, pendingUser)) {
        return NextResponse.json({ error: 'This code no longer matches the account. Ask your school for a new code. Use password reset for an existing login.' }, { status: 409 });
    }
    if (!canJoinSchool(currentUser, invite.school_id)) {
        return NextResponse.json({ error: 'This login already belongs to a school or has been disabled. Sign out and use the account invited by this school.' }, { status: 409 });
    }

    // 4. Swap user IDs in database.
    //
    // IMPORTANT ORDERING: students/class_teachers/subject_teachers all have
    // user_id (or id, for students) FOREIGN KEY ... REFERENCES users(id) ON
    // DELETE CASCADE. If any of these swap updates silently fails (e.g. a
    // constraint violation) and we still delete the old pending `users` row
    // afterward, Postgres cascades that delete and permanently destroys the
    // linked record — leaving a real, authenticated user with a `users` row
    // but no matching students/class_teachers/subject_teachers row at all.
    // So every swap must be verified BEFORE the old user row is deleted, and
    // the whole join must abort (leaving the pending row intact and
    // recoverable) if any swap doesn't affect the expected row.
    const oldUserId = pendingUser.id;

    if (pendingUser.role === 'STUDENT') {
        // Idempotency: if a previous attempt already swapped this row over
        // (e.g. the request failed on a later step and got retried with the
        // same code), the row now lives under the new userId, not oldUserId
        // — re-running the swap would find 0 rows and wrongly report failure
        // even though the student is already correctly linked.
        const { data: alreadyLinked } = await supabaseAdmin
            .from('students').select('id').eq('id', userId).maybeSingle();

        if (!alreadyLinked) {
            // The students row takes its school from the users row it points
            // at (trigger_set_student_school_id). This account is still
            // PENDING with no school, so moving the row onto it set
            // students.school_id to null and the swap was refused (23502).
            // Give the account its school first; undo that if the swap fails.
            const { error: schoolErr } = await supabaseAdmin
                .from('users').update({ school_id: pendingUser.school_id }).eq('id', userId);
            if (schoolErr) {
                console.error('[join] could not set school before student swap', { userId, schoolErr });
                return NextResponse.json({ error: 'Failed to link your student record. Please contact your school admin.' }, { status: 500 });
            }

            const { data: swapped, error: swapErr } = await supabaseAdmin
                .from('students')
                .update({ id: userId })
                .eq('id', oldUserId)
                .select('id');

            if (swapErr || !swapped || swapped.length === 0) {
                console.error('[join] students id-swap failed', { oldUserId, userId, swapErr });
                await supabaseAdmin.from('users').update({ school_id: currentUser.school_id }).eq('id', userId);
                return NextResponse.json({ error: 'Failed to link your student record. Please contact your school admin.' }, { status: 500 });
            }
        }
    } else if (pendingUser.role === 'CLASS_TEACHER' || pendingUser.role === 'SUBJECT_TEACHER') {
        // Teacher assignment rows are OPTIONAL at invite time (a teacher can
        // be created "Unassigned" with no class_teachers/subject_teachers row
        // at all), so zero rows is a normal state — only a real query error
        // may abort the join. Swap BOTH tables regardless of the exact
        // teacher role: create-user lets a SUBJECT_TEACHER also hold a
        // class_teachers row (is_class_teacher) and a CLASS_TEACHER hold a
        // subject_teachers row (subject assignments), and any row left
        // pointing at the pending user would be cascade-deleted below.
        // Idempotency: skip a table if a previous attempt already moved its
        // rows over to the new userId (retrying the update would violate the
        // user_id unique constraints).
        for (const table of ['class_teachers', 'subject_teachers'] as const) {
            const { data: alreadyLinked, error: linkedErr } = await supabaseAdmin
                .from(table).select('id').eq('user_id', userId).maybeSingle();

            if (linkedErr) {
                console.error(`[join] ${table} linked-check failed`, { oldUserId, userId, linkedErr });
                return NextResponse.json({ error: 'Failed to link your teacher record. Please contact your school admin.' }, { status: 500 });
            }

            if (!alreadyLinked) {
                const { error: swapErr } = await supabaseAdmin
                    .from(table)
                    .update({ user_id: userId })
                    .eq('user_id', oldUserId);

                if (swapErr) {
                    console.error(`[join] ${table} id-swap failed`, { oldUserId, userId, swapErr });
                    return NextResponse.json({ error: 'Failed to link your teacher record. Please contact your school admin.' }, { status: 500 });
                }
            }
        }
    }

    // Duties, parent links and driver links given before the person joined:
    // the pending row's delete below cascades over any left on it.
    const linkErr = await moveUserLinks(oldUserId, userId);
    if (linkErr) {
        console.error('[join] user link swap failed', { oldUserId, userId, linkErr });
        return NextResponse.json({ error: 'Failed to link your school records. Please contact your school admin.' }, { status: 500 });
    }

    // Update the current (real) user record with the admin-provided details.
    // Do this before deleting the old row, so if it fails we haven't
    // destroyed the pending record yet either.
    //
    // users.username is UNIQUE and the pending row still holds this exact
    // username, so it must be released first — otherwise the update below
    // ALWAYS fails with a unique violation ("Account linked but failed to
    // update records") and nobody can ever finish joining. The email is
    // staged too for the same reason, in case a future change copies it.
    const { error: stageErr } = await supabaseAdmin.from('users').update({
        email: `pending+${oldUserId}@migrating.local`,
        username: null
    }).eq('id', oldUserId);

    if (stageErr) {
        console.error('[join] Failed to stage pending row:', stageErr);
        return NextResponse.json({ error: 'Account linked but failed to update records.' }, { status: 500 });
    }

    const { error: updateErr } = await supabaseAdmin.from('users').update({
        first_name: pendingUser.first_name,
        last_name: pendingUser.last_name,
        phone: pendingUser.phone,
        job_title: pendingUser.job_title,
        username: pendingUser.username,
        role: pendingUser.role,
        school_id: pendingUser.school_id,
        is_active: true
    }).eq('id', userId);

    if (updateErr) {
        console.error('Failed to update user record:', updateErr);
        // Restore the pending row so the invite stays retryable
        await supabaseAdmin.from('users').update({
            email: pendingUser.email,
            username: pendingUser.username
        }).eq('id', oldUserId);
        return NextResponse.json({ error: 'Account linked but failed to update records.' }, { status: 500 });
    }

    // Mark the invite code used, then finally delete the old pending user
    // record — only now that every swap above is confirmed to have
    // succeeded, so this delete's cascade has nothing left to destroy.
    await supabaseAdmin.from('invite_codes').update({
        user_id: userId,
        is_used: true,
        used_at: new Date().toISOString()
    }).eq('id', invite.id);

    await supabaseAdmin.from('users').delete().eq('id', oldUserId);

    // 5. Update Clerk Metadata
    const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
    try {
        await clerk.users.updateUser(userId, {
            publicMetadata: {
                role: pendingUser.role,
                school_id: pendingUser.school_id
            }
        });
    } catch (clerkErr) {
        console.error('Failed to update Clerk metadata:', clerkErr);
    }

    return NextResponse.json({ success: true, message: 'Successfully joined school!' });

  } catch (err) {
    console.error('Join Error:', err);
    return NextResponse.json({ error: 'Could not join the school. Please try again.' }, { status: 500 });
  }
}
