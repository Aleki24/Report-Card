import { useCallback, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { waitForGoogle } from './googleSession';
import { isClerkAPIResponseError, useSSO } from '@clerk/clerk-expo';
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

/** Bound network calls after the browser has returned. */
async function bounded<T>(promise: Promise<T>, ms: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        return await Promise.race([promise, new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error('Google sign-in timed out. Check your connection and try again.')), ms);
        })]);
    } finally {
        clearTimeout(timer);
    }
}

// Expo shares one browser redirect listener across login, signup and activation.
let googleInProgress = false;

/** Keep the screen that started Google visible so it can handle verification and errors. */
export function useGoogleSignIn(verification: ReturnType<typeof useSignInCodeVerification>) {
    const { startSSOFlow } = useSSO();
    const { continueSignIn, verifySignUpEmail } = verification;
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    /** True for an activated session or an outstanding verification challenge. */
    const start = useCallback(async (inviteUsername?: string): Promise<boolean> => {
        if (googleInProgress) return false;
        googleInProgress = true;
        setError(null);
        setLoading(true);
        try {
            const result = await waitForGoogle(startSSOFlow({
                strategy: 'oauth_google',
                redirectUrl: SSO_REDIRECT_URL,
                // Keep the tab accessible when switching to a Google prompt or SMS.
                authSessionOptions: { showInRecents: true },
            }), Platform.OS === 'android' ? AppState : undefined);
            const { authSessionResult, createdSessionId, setActive, signIn } = result;
            if (createdSessionId && setActive) {
                await bounded(setActive({ session: createdSessionId }), 30_000);
                return true;
            }
            // useSSO transfers a verified Google identity to signUp for new
            // accounts. Only continue this attempt, never a previous sign-up.
            let registration = result.signUp;
            const transferred = signIn?.firstFactorVerification?.status === 'transferable';
            if (authSessionResult?.type === 'success' && transferred && registration && setActive) {
                registration = await bounded(completeGoogleProfile(registration, inviteUsername,
                    err => isClerkAPIResponseError(err) && err.errors[0]?.code === 'form_identifier_exists'), 30_000);
                if (registration.status === 'complete' && registration.createdSessionId) {
                    await bounded(setActive({ session: registration.createdSessionId }), 30_000);
                    return true;
                }
                if (!registration.missingFields.length && registration.unverifiedFields.includes('email_address')) {
                    await bounded(verifySignUpEmail(registration), 30_000);
                    return true;
                }
                setError('Google needs more account details. Choose Create account to finish setting up, or use your school invite. (G-SETUP)');
                return false;
            }
            if (authSessionResult?.type === 'success' && signIn && !transferred) {
                const outcome = await bounded(continueSignIn(signIn), 30_000);
                if (outcome !== 'unsupported') return true;
            }
            if (authSessionResult?.type !== 'cancel' && authSessionResult?.type !== 'dismiss') {
                if (!authSessionResult) setError('Sign-in isn’t ready. Please try again. (G-READY)');
                else if (authSessionResult.type !== 'success') setError('Google could not return to Skulbase. Try opening the app again. (G-RETURN)');
                else if (signIn?.status === 'needs_first_factor') setError('Use your account password or choose a different Google account. (G-VERIFY)');
                else if (signIn?.status === 'needs_second_factor') setError('This account needs another verification method. Finish verification on the web. (G-MFA)');
                else setError('Google could not verify this account. Try again with your school email or use your username and password. (G-SESSION)');
            }
            return false;
        } catch (err) {
            setError(describeAuthError(err, 'Google sign-in failed.'));
            return false;
        } finally {
            googleInProgress = false;
            setLoading(false);
        }
    }, [startSSOFlow, continueSignIn, verifySignUpEmail]);

    return { start, loading, error, clearError: () => setError(null) };
}
