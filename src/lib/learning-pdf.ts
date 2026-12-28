import { createHash } from 'node:crypto';

// Pinned from the exact verified RC5.1 cover-inclusive learner archive; private PDF bytes are never in the public catalog.
const editions = new Map<string, {bytes: number; sha256: string}>([
  ['g10-core-mathematics', { bytes: 1865896, sha256: '9315b12f432872b3ec59ba2c464c0b84904bf3af6d8b10b2d12c70aa002e2993' }],
  ['g10-computer-studies', { bytes: 4598034, sha256: '1b4492a58c8560ae802d569a6ef38aaa595068efc6c16f1ffe7292b59eb31afe' }],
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
    const data = await providers.readPrivate('learning/1.0.0-rc.5.1/' + id + '.pdf');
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
