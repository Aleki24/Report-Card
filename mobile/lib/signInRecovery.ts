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
