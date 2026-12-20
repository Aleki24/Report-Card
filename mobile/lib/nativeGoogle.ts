import type { useClerk, useSSO } from '@clerk/clerk-expo';

type Clerk = ReturnType<typeof useClerk>;
type SessionResult = Awaited<ReturnType<ReturnType<typeof useSSO>['startSSOFlow']>>;
export type NativeResult = SessionResult & { native: true };

/** The Android Credential Manager interface from @clerk/expo-google-signin 1.1.2. */
export interface GoogleDevice {
    configure(options: { webClientId: string }): void;
    presentExplicitSignIn(options: { nonce: string }): Promise<{
        type: string;
        data?: { idToken?: string };
    }>;
    signOut(): Promise<void>;
}

export type GooglePicker = { module: GoogleDevice; webClientId: string; nonce: () => string };

function pickerCode(error: unknown): string {
    return typeof error === 'object' && error && 'code' in error ? String(error.code) : '';
}

/** Keep tokens in memory and send only to Clerk. Never trust profile fields from the device. */
export async function pickGoogleAccount(picker: GooglePicker): Promise<string | null> {
    const { module, webClientId, nonce } = picker;
    if (!/^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(webClientId)) {
        throw new Error('Google sign-in is not configured. Use another sign-in method. (G-CONFIG)');
    }
    try {
        module.configure({ webClientId });
        const response = await module.presentExplicitSignIn({ nonce: nonce() });
        if (response.type === 'cancelled') return null;
        if (response.type === 'success' && response.data?.idToken) return response.data.idToken;
    } catch (err) {
        const code = pickerCode(err);
        if (code === 'SIGN_IN_CANCELLED') return null;
        if (code === 'NO_SAVED_CREDENTIAL_FOUND') {
            throw new Error('Add a Google account to this phone or use another sign-in method. (G-ACCOUNT)');
        }
        if (code === 'NOT_CONFIGURED' || (err instanceof Error && /developer.error|developer console|28444/i.test(err.message))) {
            throw new Error('Google does not recognise this app build. Use another sign-in method. (G-CONFIG)');
        }
    }
    throw new Error('Android could not open your Google account. Try another sign-in method. (G-DEVICE)');
}

/**
 * Follow Clerk's native Google strategy using the same client and secure cache
 * as passwords, school invitations and the existing browser recovery flow.
 * No stale sign-up resource can supply a session for a different attempt.
 */
export async function exchangeGoogleToken(
    clerk: Clerk,
    token: string,
    isUnregistered: (err: unknown) => boolean,
    limit: <T>(promise: Promise<T>, ms: number) => Promise<T>,
): Promise<NativeResult> {
    const client = clerk.client;
    if (!client || clerk.session || !token) throw new Error('Sign-in isn’t ready. (G-READY)');
    const auth = { strategy: 'google_one_tap' as const, token };
    const common = {
        native: true as const, authSessionResult: null,
        setActive: (params: Parameters<Clerk['setActive']>[0]) => clerk.setActive(params),
    };
    let signIn;
    try {
        signIn = await limit(client.signIn.create(auth), 30_000);
    } catch (err) {
        if (!isUnregistered(err) || clerk.session || clerk.client?.id !== client.id) throw err;
        const signUp = await limit(client.signUp.create(auth), 30_000);
        return { ...common, signUp, createdSessionId: signUp.createdSessionId };
    }
    if (signIn.firstFactorVerification?.status === 'transferable') {
        if (clerk.session || !signIn.id || clerk.client?.signIn.id !== signIn.id) {
            throw new Error('This sign-in is no longer current. (G-EXPIRED)');
        }
        const signUp = await limit(client.signUp.create({ transfer: true }), 30_000);
        return { ...common, signIn, signUp, createdSessionId: signUp.createdSessionId };
    }
    return { ...common, signIn, createdSessionId: signIn.createdSessionId };
}
