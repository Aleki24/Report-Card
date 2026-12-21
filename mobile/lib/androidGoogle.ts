import type { useSSO, useClerk } from '@clerk/clerk-expo';
import { AppState, Linking } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as SecureStore from 'expo-secure-store';
import { completedOnDevice } from './nativeGoogle';
import { googleRequest } from './signInRecovery';
import { bounded, callbackNonce, matchesGoogleAttempt, openGoogleTab } from './googleSession';

type Clerk = ReturnType<typeof useClerk>;
type GoogleResult = Awaited<ReturnType<ReturnType<typeof useSSO>['startSSOFlow']>>;

const PENDING = 'skulbase.google.pending';
const interrupted = 'This sign-in has expired or belongs to a different attempt. Please start again. (G-EXPIRED)';

// Match the installed Clerk useSSO protocol. Only Android needs different
// browser lifecycle handling. Clerk owns the exchange, client and token cache.
export async function androidGoogle(
    clerk: Clerk, redirectUrl: string, resume: boolean, invite: boolean, email?: string,
): Promise<GoogleResult> {
    const client = clerk.client;
    if (!client || clerk.session) throw new Error('Sign-in isn’t ready. (G-READY)');
    const before = new Set((client.sessions ?? []).map(s => s.id));
    let attempt = client.signIn;
    let url: string;
    let id = attempt.id;
    if (resume) {
        const [saved, initial] = await Promise.all([SecureStore.getItemAsync(PENDING), Linking.getInitialURL()]);
        if (!initial || !matchesGoogleAttempt(saved, attempt.id, Date.now())) throw new Error(interrupted);
        url = initial;
        await SecureStore.deleteItemAsync(PENDING);
    } else {
        attempt = await bounded(attempt.create(googleRequest(redirectUrl, email)), 30_000);
        id = attempt.id;
        const external = attempt.firstFactorVerification.externalVerificationRedirectURL;
        if (!external || !attempt.id) throw new Error('Could not start Google sign-in. (G-OPEN)');
        // Save only a short-lived attempt ID, never tokens, callback URLs or invite codes.
        // An invite is intentionally memory-only and must be restarted if the app dies.
        const marker = JSON.stringify({ id: attempt.id, started: Date.now() });
        if (!invite) await SecureStore.setItemAsync(PENDING, marker).catch(() => {});
        try {
            url = await openGoogleTab(redirectUrl, AppState,
                receive => Linking.addEventListener('url', event => receive(event.url)),
                () => WebBrowser.openBrowserAsync(external.toString(), { showInRecents: true }));
        } finally {
            if (!invite) await SecureStore.deleteItemAsync(PENDING).catch(() => {});
        }
    }

    if (!id || clerk.client?.signIn.id !== id || clerk.session) throw new Error(interrupted);
    const rotatingTokenNonce = callbackNonce(url, redirectUrl);
    const signIn = await bounded(attempt.reload({ rotatingTokenNonce }), 30_000);
    if (signIn.id !== id) throw new Error(interrupted);
    if (!completedOnDevice(clerk, before, signIn, 'signIn') && (clerk.client?.signIn.id !== id || clerk.session)) {
        throw new Error(interrupted);
    }
    const status = signIn.firstFactorVerification.status;
    if (status === 'failed' || status === 'expired') {
        throw new Error('Google could not verify the account. Please sign in again. (G-VERIFY)');
    }
    const signUp = status === 'transferable' ? await bounded(client.signUp.create({ transfer: true }), 30_000) : undefined;
    if (signUp?.id && !completedOnDevice(clerk, before, signUp, 'signUp') && clerk.client?.signUp.id !== signUp.id) {
        throw new Error(interrupted);
    }
    const completed = signUp ?? signIn;
    const session = completed.status === 'complete' ? completed.createdSessionId : null;
    if (session && before.has(session)) throw new Error(interrupted);
    return {
        authSessionResult: { type: 'success', url },
        signIn, signUp,
        // Never use a session from a previous sign-up on the same phone.
        createdSessionId: session,
        setActive: params => clerk.setActive(params),
    };
}
