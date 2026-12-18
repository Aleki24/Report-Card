import { NextRequest, NextResponse } from 'next/server';
import { createClerkClient } from '@clerk/nextjs/server';
import { createSupabaseAdmin } from '@/lib/supabase-admin';
import { rateLimitShared } from '@/lib/rate-limit';
import { isPlatformOwnerEmail } from '@/lib/school-approval';
import { isUniqueViolationOn } from '@/lib/postgrest';

function existingAccount() {
    return NextResponse.json(
        { code: 'ACCOUNT_EXISTS', error: 'This email already has an account. Sign in or reset your password to continue.' },
        { status: 409 }
    );
}

export async function POST(request: NextRequest) {
    try {
        // Unauthenticated endpoint: throttle account creation per IP to
        // prevent account/DB flooding and email enumeration.
        const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
            || request.headers.get('x-real-ip')?.trim()
            || 'unknown';
        const limit = await rateLimitShared(`signup:${ip}`, { maxRequests: 5, windowMs: 60_000 });
        if (!limit) {
            return NextResponse.json(
                { error: 'Too many attempts. Please wait a minute and try again.' },
                { status: 429 }
            );
        }

        const body = await request.json();
        const { email, password, first_name, last_name } = body;

        if (!email || !password || !first_name || !last_name) {
            return NextResponse.json(
                { error: 'All fields are required: email, password, first_name, last_name' },
                { status: 400 }
            );
        }

        // An address typed here is never proven (Clerk marks server-created
        // emails verified); the platform owner signs in with Google instead.
        if (isPlatformOwnerEmail(email)) {
            return NextResponse.json({ error: 'Use “Continue with Google” for this email address.' }, { status: 400 });
        }

        if (typeof password !== 'string' || password.length < 8) {
            return NextResponse.json({ error: 'Password must be at least 8 characters' }, { status: 400 });
        }

        const supabaseAdmin = createSupabaseAdmin();

        const { data: existingUser } = await supabaseAdmin
            .from('users')
            .select('id')
            .eq('email', email.trim())
            .maybeSingle();

        if (existingUser) return existingAccount();

        const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
        let clerkUser;
        try {
            clerkUser = await clerk.users.createUser({
                emailAddress: [email.trim()],
                password,
                firstName: first_name,
                lastName: last_name,
                publicMetadata: { role: 'PENDING', school_id: null },
                skipPasswordChecks: false,
            });
        } catch (clerkErr) {
            const issue = (clerkErr as { errors?: { code?: string; message?: string; longMessage?: string }[] }).errors?.[0];
            if (issue?.code === 'form_identifier_exists') return existingAccount();
            if (issue?.code === 'form_password_pwned') {
                return NextResponse.json({
                    error: 'This password appeared in a data breach. Choose a different, unique password to create your account.',
                }, { status: 400 });
            }
            const message = issue?.longMessage || issue?.message || 'Could not create your account. Please try again.';
            return NextResponse.json({ error: message }, { status: 400 });
        }

        const userId = clerkUser.id;

        const row = {
            id: userId,
            first_name,
            last_name,
            email: email.trim(),
            username: email.trim().toLowerCase().split('@')[0] || userId,
            role: 'PENDING',
            is_active: true,
            school_id: null,
        };
        let { error: profileError } = await supabaseAdmin.from('users').insert(row);
        // Another account already uses this email prefix (info@, admin@) as its username.
        if (profileError && isUniqueViolationOn(profileError, /users_username_key/)) {
            ({ error: profileError } = await supabaseAdmin.from('users').insert({ ...row, username: userId }));
        }

        // The Clerk webhook may already have created this exact login.
        if (profileError?.code === '23505') {
            const { data: linked } = await supabaseAdmin.from('users').select('email').eq('id', userId).maybeSingle();
            if (linked?.email?.toLowerCase() === email.trim().toLowerCase()) profileError = null;
        }
        if (profileError) {
            console.error('[signup] profile insert failed:', profileError);
            await clerk.users.deleteUser(userId).catch(() => {});
            if (isUniqueViolationOn(profileError, /users_email_key/)) return existingAccount();
            return NextResponse.json({ error: 'Could not finish creating your account. Please try again.' }, { status: 500 });
        }

        return NextResponse.json({
            success: true,
            message: 'Account created! You can now sign in.',
        });
    } catch (err: unknown) {
        console.error('Signup error:', err);
        return NextResponse.json({ error: 'Signup failed. Please try again.' }, { status: 500 });
    }
}
