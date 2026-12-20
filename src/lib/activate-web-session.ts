type Session = { id: string; status: string; user?: { id: string } | null };
type Clerk = {
  readonly session: Session | null | undefined;
  readonly client: { sessions: Session[]; reload(): Promise<unknown> } | undefined;
};

export const SESSION_ERROR = 'Your session did not open. Please sign in again. (G-ACTIVE)';

async function waitForSession<T>(work: Promise<T>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(SESSION_ERROR)), 30_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Clerk may resolve setActive without opening the requested session.
 * Only proceed with the active account from this attempt, including on shared computers. */
export async function activateWebSession(
  clerk: Clerk,
  id: string,
  setActive: (params: { session: string }) => Promise<unknown>,
  expectedUser?: string,
): Promise<void> {
  const matches = (s: Session | null | undefined) =>
    s?.id === id && s.status === 'active' && (!expectedUser || s.user?.id === expectedUser);
  if (!id) throw new Error(SESSION_ERROR);
  if (matches(clerk.session)) return;
  if (!clerk.client || clerk.session) throw new Error(SESSION_ERROR);
  if (!clerk.client.sessions.some(matches)) {
    await waitForSession(clerk.client.reload());
    if (matches(clerk.session)) return;
    if (clerk.session || !clerk.client?.sessions.some(matches)) throw new Error(SESSION_ERROR);
  }
  await waitForSession(setActive({ session: id }));
  if (!matches(clerk.session)) throw new Error(SESSION_ERROR);
}
