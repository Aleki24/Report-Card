/**
 * The page an invite code is redeemed on, with the code already filled in —
 * opening it checks the code straight away, so nobody has to retype it.
 * Without a code, the bare page. Client-safe; pass the site origin to get an
 * absolute URL for SMS/email.
 */
export function activationUrl(code?: string | null, origin = ''): string {
  return code ? `${origin}/activate?code=${encodeURIComponent(code)}` : `${origin}/activate`;
}

export const INVITE_CODE_LENGTH = 6;

/**
 * The invite code in whatever the user typed or pasted: the bare code in any
 * case, with stray spaces or dashes, or a whole activation link.
 */
export function extractInviteCode(raw: string): string {
  const fromLink = raw.match(/[?&]code=([^&#\s]+)/i)?.[1];
  const candidate = fromLink ? decodeURIComponent(fromLink) : raw;
  return candidate.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, INVITE_CODE_LENGTH);
}

/**
 * The invite code (and chosen username) kept while Google signs the person in
 * during activation. Kept in localStorage as well as the tab's session, since
 * phones often finish the Google round-trip in a new tab; read back once by
 * /activate/process, or by onboarding if the person lands there instead.
 */
const PENDING_CODE_KEY = 'activate_invite_code';
const PENDING_USERNAME_KEY = 'activate_username';
const STARTED_KEY = 'activate_started';
// This only limits the local handoff across the Google redirect. The school's
// actual invite is still valid until the server says otherwise.
const HANDOFF_MS = 15 * 60_000;

function storages(): Storage[] {
  const available: Storage[] = [];
  for (const key of ['sessionStorage', 'localStorage'] as const) {
    try { available.push(window[key]); } catch { /* One storage area may be blocked. */ }
  }
  return available;
}

export function savePendingActivation(code: string, username: string): void {
  for (const s of storages()) {
    try {
      s.removeItem(STARTED_KEY);
      s.setItem(PENDING_CODE_KEY, code);
      s.setItem(PENDING_USERNAME_KEY, username);
      s.setItem(STARTED_KEY, String(Date.now()));
    } catch { /* storage blocked */ }
  }
}

export function readPendingActivation(): { code: string | null; username: string | null } {
  for (const s of storages()) {
    try {
      const code = s.getItem(PENDING_CODE_KEY);
      if (!code) continue;
      const started = Number(s.getItem(STARTED_KEY));
      const age = Date.now() - started;
      if (started > 0 && age >= 0 && age < HANDOFF_MS) return { code, username: s.getItem(PENDING_USERNAME_KEY) };
      removeActivation(s);
    } catch { /* storage blocked */ }
  }
  return { code: null, username: null };
}

function removeActivation(storage: Storage) {
  storage.removeItem(STARTED_KEY);
  storage.removeItem(PENDING_CODE_KEY);
  storage.removeItem(PENDING_USERNAME_KEY);
}

export function clearPendingActivation(): void {
  for (const s of storages()) {
    try { removeActivation(s); } catch { /* storage blocked */ }
  }
}
