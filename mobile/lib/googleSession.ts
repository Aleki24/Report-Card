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
