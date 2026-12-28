import { createHash } from 'node:crypto';

// Generated only from the exact verified learner archive by scripts/stage-grade10.py.
const editions = new Map<string, {bytes: number; sha256: string}>([
  ['g10-core-mathematics', { bytes: 3414797, sha256: '320e91e5fa7ebaa2206a6a651937c12102a0f1f910fee439a68d1487d293b977' }],
  ['g10-computer-studies', { bytes: 4223037, sha256: '86426b70101bc92152cd07245ebafb8b55fa717ceec9cdbef6af410a59359942' }],
]);

type Providers = {
  identity: () => Promise<string | null>;
  // Only the server may supply a short-lived grant.
  entitlement?: (account: string) => Promise<{ account: string; expiresAt: number; active: boolean } | null>;
  readPrivate?: (key: string) => Promise<ArrayBuffer>;
};

export async function learningPdf(id: string, providers: Providers) {
  const headers = new Headers({
    'Cache-Control': 'private, no-store, max-age=0',
    'Vary': 'Cookie, Authorization',
    'X-Content-Type-Options': 'nosniff',
  });
  const deny = (status: number) => new Response(null, { status, headers });
  const edition = editions.get(id);
  if (!edition) return deny(404);
  try {
    const account = await providers.identity();
    if (!account) return deny(401);
    if (!providers.entitlement) return deny(503);
    const grant = await providers.entitlement(account);
    if (grant?.active !== true || grant.account !== account ||
        !Number.isFinite(grant.expiresAt) || grant.expiresAt <= Date.now()) return deny(403);
    if (!edition.bytes || !providers.readPrivate) return deny(503);
    const data = await providers.readPrivate('learning/1.0.0-rc.3/' + id + '.pdf');
    if (data.byteLength !== edition.bytes ||
        createHash('sha256').update(new Uint8Array(data)).digest('hex') !== edition.sha256 ||
        grant.expiresAt <= Date.now()) return deny(503);
    const fresh = await providers.entitlement(account);
    if (fresh?.account !== account || fresh.active !== true || !Number.isFinite(fresh.expiresAt) || fresh.expiresAt <= Date.now()) return deny(403);
    headers.set('Content-Type', 'application/pdf');
    headers.set('Content-Disposition', 'attachment; filename="' + id + '.pdf"');
    headers.set('X-PDF-Bytes', String(data.byteLength));
    // Stream verified bytes so large editions do not require a buffered platform response.
    return new Response(new Blob([data]).stream(), { headers });
  } catch {
    return deny(503);
  }
}
