import { useCallback, useRef, useState } from 'react';
import { isClerkAPIResponseError, useSSO } from '@clerk/clerk-expo';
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

/** The browser may never return after Android suspends a custom tab. */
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

/** Keep the screen that started Google visible so it can handle verification and errors. */
export function useGoogleSignIn(verification: ReturnType<typeof useSignInCodeVerification>) {
    const { startSSOFlow } = useSSO();
    const { continueSignIn } = verification;
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const running = useRef(false);

    /** True for an activated session or an outstanding verification challenge. */
    const start = useCallback(async (): Promise<boolean> => {
        if (running.current) return false;
        running.current = true;
        setError(null);
        setLoading(true);
        try {
            const result = await bounded(startSSOFlow({ strategy: 'oauth_google', redirectUrl: SSO_REDIRECT_URL }), 120_000);
            const { authSessionResult, createdSessionId, setActive, signIn } = result;
            if (createdSessionId && setActive) {
                await bounded(setActive({ session: createdSessionId }), 30_000);
                return true;
            }
            if (authSessionResult?.type === 'success' && signIn) {
                const outcome = await bounded(continueSignIn(signIn), 30_000);
                if (outcome !== 'unsupported') return true;
            }
            if (authSessionResult?.type !== 'cancel' && authSessionResult?.type !== 'dismiss') {
                setError(!authSessionResult ? 'Sign-in isn’t ready. Please try again.' :
                    'Google returned without finishing sign-in. Try again or sign in on the web to complete verification.');
            }
            return false;
        } catch (err) {
            setError(describeAuthError(err, 'Google sign-in failed.'));
            return false;
        } finally {
            running.current = false;
            setLoading(false);
        }
    }, [startSSOFlow, continueSignIn]);

    return { start, loading, error, clearError: () => setError(null) };
}
