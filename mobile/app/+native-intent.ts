/**
 * Clerk's Expo browser session listens for this same return URL. On a warm
 * return, leave the original login, signup or invite screen mounted to finish
 * the flow. Only the router ignores the event. Never forward OAuth parameters
 * to a screen on a cold launch.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
    const target = path.split(/[?#]/, 1)[0].replace(/\/$/, '');
    if (target === 'skulbase://sso-callback' || target === 'skulbase:///sso-callback' || target === '/sso-callback') {
        return initial ? '/sso-callback' : null;
    }
    return path;
}
