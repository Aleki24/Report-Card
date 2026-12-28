import { createHash } from 'node:crypto';

// Pinned from the exact verified RC5.1 learner archive; private PDF bytes are never in the public catalog.
const editions = new Map<string, {bytes: number; sha256: string}>([
  ['g10-core-mathematics', { bytes: 5030703, sha256: '10a5d757c7e74afde0290220df7ba709dc0d1077de985ffcdb4458bdd5a80ec2' }],
  ['g10-computer-studies', { bytes: 6055052, sha256: '8790373eba37dbd43de6879ad0b8829fb07236536ff879894b11bcf7649e21c4' }],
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
