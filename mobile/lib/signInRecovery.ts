import type { useSignIn } from '@clerk/clerk-expo';

type SignIn = NonNullable<ReturnType<typeof useSignIn>['signIn']>;
type FirstFactor = NonNullable<SignIn['supportedFirstFactors']>[number];

export function recoveryEmail(value: string): string | null {
    const address = value.trim();
    if (address.length > 254 || /\.local$/i.test(address)) return null;
    return /^[^\s@<>]+@[^\s@<>.]+(?:\.[^\s@<>.]+)+$/.test(address) ? address : null;
}

// Only the explicit recovery action shares an email with Google. Clerk's
// default prompt is select_account even when just a hint is supplied. The
// hint is never proof of identity. Clerk still owns the entire exchange.
export function googleRequest(redirectUrl: string, email?: string) {
    const request = { strategy: 'oauth_google' as const, redirectUrl };
    if (email === undefined) return request;
    const oidcLoginHint = recoveryEmail(email);
    if (!oidcLoginHint) throw new Error('Enter your Google email address.');
    return { ...request, oidcLoginHint, oidcPrompt: 'consent' };
}

// Use only an email factor offered for this attempt. Never fall back to
// SMS, a reset, an invite, or creating an account when email is unavailable.
export async function requestSignInEmail(
    signIn: SignIn,
    email: string,
    send: (attempt: SignIn, factor: Extract<FirstFactor, { strategy: 'email_code' }>) => Promise<void>,
): Promise<boolean> {
    const identifier = recoveryEmail(email);
    if (!identifier) return false;
    const attempt = await signIn.create({ identifier });
    if (attempt.status !== 'needs_first_factor') return false;
    const factor = attempt.supportedFirstFactors?.find(
        (candidate): candidate is Extract<FirstFactor, { strategy: 'email_code' }> =>
            candidate.strategy === 'email_code' && !!candidate.emailAddressId && !/\.local$/i.test(candidate.safeIdentifier),
    );
    if (!factor) return false;
    await send(attempt, factor);
    return true;
}

export const sessionConflict = 'This phone has a saved Skulbase session. Reset sign-in here, then choose your account again. (G-SESSION-OPEN)';

export function isSessionConflict(code?: string, message?: string) {
    return code === 'session_exists' || code === 'session_already_exists'
        || /^(?:you['’]re|you are) already signed in[.!]?$/i.test(message?.trim() ?? '');
}

export function canResetSignIn(message?: string | null) {
    return !!message && (/\(G-(?:SESSION-OPEN|EXPIRED|ACTIVE|READY)\)$/.test(message) || isSessionConflict(undefined, message));
}

// The user explicitly confirmed reset from the signed-out screen. A saved
// session on a shared phone is never proof of the identity being entered.
export async function resetPhoneSession(
    clerk: {
        readonly session: unknown;
        readonly client?: { id?: string; sessions: { id: string; status: string }[]; reload(): Promise<unknown> };
        signOut(options: { sessionId: string }): Promise<unknown>;
    },
    limit: <T>(promise: Promise<T>, ms: number) => Promise<T>,
) {
    const client = clerk.client;
    if (!client?.id || clerk.session) return 'changed';
    const id = client.id;
    const saved = (sessions: typeof client.sessions) =>
        sessions.filter(s => s.status === 'active' || s.status === 'pending');
    const before = saved(client.sessions).map(s => s.id);
    await limit(client.reload(), 15_000);
    if (clerk.session || clerk.client?.id !== id) return 'changed';
    const sessions = saved(clerk.client.sessions);
    if (!sessions.length) return 'empty';
    if (sessions.length !== 1 || before.length > 1 || (before.length && before[0] !== sessions[0].id)) return 'changed';
    await limit(clerk.signOut({ sessionId: sessions[0].id }), 15_000);
    if (clerk.session || clerk.client?.sessions.some(s=>s.id===sessions[0].id && (s.status==='active'||s.status==='pending'))) {
        return 'changed';
    }
    return 'reset';
}
