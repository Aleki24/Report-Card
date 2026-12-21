import { useCallback, useState } from 'react';
import { Platform } from 'react-native';
import { activateClerkSession, bounded, waitForGoogle } from './googleSession';
import { googlePicker } from './googleDevice';
import { isSessionConflict, sessionConflict } from './signInRecovery';
import { completedOnDevice, exchangeGoogleToken, pickGoogleAccount } from './nativeGoogle';
import { androidGoogle } from './androidGoogle';
import { isClerkAPIResponseError, useClerk, useSSO } from '@clerk/clerk-expo';
import { completeGoogleProfile } from './googleRegistration';
import * as AuthSession from 'expo-auth-session';
import type { useSignInCodeVerification } from './useSignInCodeVerification';
import { NETWORK_ERROR_MESSAGE } from './api';

/**
 * Where Google sends the browser back to the app. A production Clerk instance
 * only completes native SSO for redirect URLs on its allowlist, so this must
 * match an entry there exactly (Clerk Dashboard → Native applications, or
 * POST /v1/redirect_urls). It resolves to the app route app/(auth)/sso-callback.
 */
export const SSO_REDIRECT_URL = AuthSession.makeRedirectUri({ scheme: 'skulbase', path: 'sso-callback' });

/** Network failures from Clerk or our API ("fetch failed: java.net…", "Network request failed"). */
function networkMessage(err: unknown): string | null {
    const text = err instanceof Error ? err.message : '';
    return /fetch failed|network request failed|java\.net|socket|timed? ?out|connection/i.test(text) ? NETWORK_ERROR_MESSAGE : null;
}

/** Turns a Clerk or network failure into the message the auth screens show. */
export function describeAuthError(err: unknown, fallback: string): string {
    if (Platform.OS === 'android') {
        const first = isClerkAPIResponseError(err) ? err.errors[0] : undefined;
        if (isSessionConflict(first?.code, first?.longMessage ?? first?.message ?? (err instanceof Error ? err.message : undefined))) {
            return sessionConflict;
        }
    }
    if (isClerkAPIResponseError(err)) return err.errors[0]?.longMessage ?? err.errors[0]?.message ?? fallback;
    return networkMessage(err) ?? (err instanceof Error ? err.message : fallback);
}

/** A friendlier message for known Clerk error codes, else Clerk's own (as the web's clerkMessage). */
export function clerkMessage(err: unknown, byCode: Readonly<Record<string, string>>, fallback: string): string {
    if (isClerkAPIResponseError(err)) {
        const first = err.errors[0];
        return (first?.code && byCode[first.code]) || first?.longMessage || first?.message || fallback;
    }
    return networkMessage(err) ?? (err instanceof Error ? err.message : fallback);
}

// Never open the browser on native cancellation. The user can explicitly
// choose the email-specific browser flow from Sign-in help instead.
async function startAndroid(clerk: ReturnType<typeof useClerk>, resume: boolean, invite: boolean, email?: string) {
    if (!googlePicker || resume || email !== undefined) {
        return androidGoogle(clerk, SSO_REDIRECT_URL, resume, invite, email);
    }
    if (!clerk.loaded || !clerk.client || clerk.session) throw new Error('Sign-in isn’t ready. (G-READY)');
    const clientId = clerk.client.id;
    const attemptId = clerk.client.signIn.id;
    const token = await bounded(pickGoogleAccount(googlePicker), 120_000);
    if (!token) return null;
    if (!clerk.client || clerk.client.id !== clientId || clerk.client.signIn.id !== attemptId) {
        throw new Error('This sign-in is no longer current. (G-EXPIRED)');
    }
    return exchangeGoogleToken(clerk, token, err => isClerkAPIResponseError(err)
        && err.errors.some(e => e.code === 'external_account_not_found'), bounded);
}

// All entry points share one in-flight sign-in, including the native picker.
let googleInProgress = false;

/** Keep the screen that started Google visible so it can handle verification and errors. */
export function useGoogleSignIn(verification: ReturnType<typeof useSignInCodeVerification>) {
    const { startSSOFlow } = useSSO();
    const clerk = useClerk();
    const { continueSignIn, verifySignUpEmail } = verification;
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    /** True for an activated session or an outstanding verification challenge. */
    const run = useCallback(async (resume: boolean, inviteUsername?: string, email?: string): Promise<boolean> => {
        if (googleInProgress) return false;
        googleInProgress = true;
        setError(null);
        setLoading(true);
        try {
            const result = Platform.OS === 'android'
                ? await startAndroid(clerk, resume, inviteUsername !== undefined, email)
                : await waitForGoogle(startSSOFlow({ strategy: 'oauth_google', redirectUrl: SSO_REDIRECT_URL }));
            if (!result) return false;
            const native = 'native' in result && result.native === true;
            const { authSessionResult, createdSessionId, setActive, signIn } = result;
            if (createdSessionId && setActive) {
                await activateClerkSession(clerk, createdSessionId, setActive);
                return true;
            }
            // useSSO transfers a verified Google identity to signUp for new
            // accounts. Only continue this attempt, never a previous sign-up.
            let registration = result.signUp;
            const transferred = native ? !!registration : signIn?.firstFactorVerification?.status === 'transferable';
            if ((native || authSessionResult?.type === 'success') && transferred && registration && setActive) {
                const before = new Set((clerk.client?.sessions ?? []).map(s => s.id));
                registration = await bounded(completeGoogleProfile(registration, inviteUsername,
                    err => isClerkAPIResponseError(err) && err.errors[0]?.code === 'form_identifier_exists'), 30_000);
                if (Platform.OS === 'android' && (
                    (registration.createdSessionId && before.has(registration.createdSessionId))
                    || (registration.id && clerk.client?.signUp.id !== registration.id &&
                        !completedOnDevice(clerk, before, registration, 'signUp'))
                )) {
                    throw new Error('This sign-in is no longer current. (G-EXPIRED)');
                }
                if (registration.status === 'complete' && registration.createdSessionId) {
                    await activateClerkSession(clerk, registration.createdSessionId, setActive);
                    return true;
                }
                if (!registration.missingFields.length && registration.unverifiedFields.includes('email_address')) {
                    await bounded(verifySignUpEmail(registration), 30_000);
                    return true;
                }
                setError('Google needs more account details. Choose Create account to finish setting up, or use your school invite. (G-SETUP)');
                return false;
            }
            if ((native || authSessionResult?.type === 'success') && signIn && !transferred) {
                const outcome = await bounded(continueSignIn(signIn), 30_000);
                if (outcome !== 'unsupported') return true;
            }
            if (authSessionResult?.type !== 'cancel' && authSessionResult?.type !== 'dismiss') {
                if (!native && !authSessionResult) setError('Sign-in isn’t ready. Please try again. (G-READY)');
                else if (!native && authSessionResult?.type !== 'success') setError('Google could not return to Skulbase. Try opening the app again. (G-RETURN)');
                else if (signIn?.status === 'needs_first_factor') setError('Use your account password or choose a different Google account. (G-VERIFY)');
                else if (signIn?.status === 'needs_second_factor') setError('This account needs another verification method. Finish verification on the web. (G-MFA)');
                else setError('Google could not verify this account. Try again with your school email or use your username and password. (G-SESSION)');
            }
            return false;
        } catch (err) {
            if (Platform.OS === 'android' && isClerkAPIResponseError(err) && err.errors[0]?.code === 'too_many_requests') {
                setError('Too many requests. Please wait before trying again.');
            } else {
                setError(describeAuthError(err, 'Google sign-in failed.'));
            }
            return false;
        } finally {
            googleInProgress = false;
            setLoading(false);
        }
    }, [clerk, startSSOFlow, continueSignIn, verifySignUpEmail]);

    const start = useCallback((username?: string) => run(false, username), [run]);
    const startForEmail = useCallback((email: string) => run(false, undefined, email), [run]);
    const resume = useCallback(() => run(true), [run]);

    return { start, startForEmail, resume, loading, error, clearError: () => setError(null) };
}
