type AppVisibility = {
    currentState: string | null;
    addEventListener(event: 'change', listener: (state: string) => void): { remove(): void };
};

/**
 * On Android the browser and the app that receives a Google prompt each take
 * Skulbase into the background. Allow time there without abandoning the Clerk
 * attempt. Still bound a stalled launch and a missing callback on return.
 */
export async function waitForGoogle<T>(flow: Promise<T>, android?: AppVisibility): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let subscription: { remove(): void } | undefined;
    try {
        const timeout = new Promise<never>((_, reject) => {
            const monitor = (state: string | null) => {
                clearTimeout(timer);
                if (state === 'background' || state === 'inactive') return;
                timer = setTimeout(() => reject(new Error(
                    'Google sign-in took too long. If you’re waiting for a code, use another verification method or your Skulbase password.',
                )), 120_000);
            };
            subscription = android?.addEventListener('change', monitor);
            monitor(android?.currentState ?? null);
        });
        return await Promise.race([flow, timeout]);
    } finally {
        subscription?.remove();
        clearTimeout(timer);
    }
}

// Match the two forms Expo Router reserves for our production scheme.
// Never accept a prefix match (another route) or a session ID from a URL.
export function isGoogleReturn(url: string, redirect: string): boolean {
    const target = url.split(/[?#]/, 1)[0].replace(/\/$/, '');
    return target === redirect || (redirect === 'skulbase://sso-callback' && target === 'skulbase:///sso-callback');
}

export function callbackNonce(url: string, redirect: string): string {
    if (!isGoogleReturn(url, redirect)) throw new Error('Unexpected Google return address. (G-RETURN)');
    const params = new URL(url).searchParams;
    if (params.has('error') || params.has('error_description')) {
        throw new Error('Google did not approve sign-in. Choose another method or try again. (G-DENIED)');
    }
    const nonce = params.getAll('rotating_token_nonce');
    if (nonce.length !== 1 || !nonce[0]) {
        throw new Error('The Google return link was incomplete. Please start again. (G-LINK)');
    }
    return nonce[0];
}

export function matchesGoogleAttempt(saved: string | null, id: string | undefined, now: number): boolean {
    if (!saved || !id) return false;
    try {
        const attempt = JSON.parse(saved);
        return attempt?.id === id && Number.isFinite(attempt.started) &&
            now >= attempt.started && now - attempt.started < 15 * 60_000;
    } catch {
        return false;
    }
}

/**
 * Expo's Android openAuthSessionAsync races the URL against AppState.active.
 * A resume is not a cancellation. Keep listening briefly after returning and
 * let the exact callback win, even if it arrives after the foreground event.
 */
export async function openGoogleTab(
    redirect: string,
    app: AppVisibility,
    listen: (receive: (url: string) => void) => { remove(): void },
    launch: () => Promise<{ type: string }>,
): Promise<string> {
    let grace: ReturnType<typeof setTimeout> | undefined;
    let links: { remove(): void } | undefined;
    let visibility: { remove(): void } | undefined;
    try {
        const callback = new Promise<string>((resolve, reject) => {
            let away = false;
            links = listen(url => { if (isGoogleReturn(url, redirect)) resolve(url); });
            visibility = app.addEventListener('change', state => {
                if (state === 'background' || state === 'inactive') {
                    away = true;
                    clearTimeout(grace);
                } else if (state === 'active' && away) {
                    away = false;
                    grace = setTimeout(() => reject(new Error(
                        'Google sign-in closed before Skulbase received the return link. (G-RETURN)',
                    )), 4_000);
                }
            });
            launch().then(result => {
                if (result.type !== 'opened') reject(new Error('Could not open Google sign-in. (G-OPEN)'));
            }, reject);
        });
        return await waitForGoogle(callback, app);
    } finally {
        links?.remove();
        visibility?.remove();
        clearTimeout(grace);
    }
}

/** Bound network calls before and after opening the browser. */
export async function bounded<T>(promise: Promise<T>, ms: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        return await Promise.race([promise, new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error('Google sign-in timed out. Check your connection and try again.')), ms);
        })]);
    } finally {
        clearTimeout(timer);
    }
}

/** Clerk resolves an unknown session ID to null. Refresh once if the client
 * snapshot lags behind the sign-in response, and never select another ID. */
export async function activateGoogleSession(
    clerk: {
        readonly session: { id: string; status: string } | null | undefined;
        readonly client: { sessions: { id: string; status: string }[]; reload(): Promise<unknown> } | undefined;
    },
    session: string,
    setActive: (params: { session: string }) => Promise<unknown>,
) {
    const failure = 'Google returned, but your session did not open. Please sign in again. (G-ACTIVE)';
    const matches = (candidate: { id: string; status: string } | null | undefined) =>
        candidate?.id === session && (candidate.status === 'active' || candidate.status === 'pending');
    if (matches(clerk.session)) return;
    if (!clerk.client || clerk.session) throw new Error(failure);
    if (!clerk.client.sessions.some(matches)) {
        await bounded(clerk.client.reload(), 30_000);
        if (matches(clerk.session)) return;
        if (clerk.session || !clerk.client.sessions.some(matches)) throw new Error(failure);
    }
    await bounded(setActive({ session }), 30_000);
    if (!matches(clerk.session)) throw new Error(failure);
}
