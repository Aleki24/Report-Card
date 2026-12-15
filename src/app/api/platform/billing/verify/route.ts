import { randomInt, createHash } from 'node:crypto';
import { auth, createClerkClient } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { BILLING_OWNER_EMAIL } from '@/lib/school-billing';
import { ownerAddress } from '@/lib/platform-owner';
import { HttpError, parseBody, errorResponse } from '@/lib/platform/access';
import { rateLimitShared } from '@/lib/rate-limit';
import { sendEmail } from '@/lib/email';

export const runtime = 'nodejs';
const schema = z.discriminatedUnion('action', [
    z.object({ action: z.literal('send') }),
    z.object({ action: z.literal('verify'), code: z.string().regex(/^\d{8}$/) }),
]);

export async function POST(request: Request) {
    try {
        const { userId, sessionId } = await auth();
        if (!userId || !sessionId) throw new HttpError(401, 'Please sign in again.');
        const input = await parseBody(request, schema);
        const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
        const user = await clerk.users.getUser(userId);
        const address = ownerAddress(user);
        if (!address || address.id !== user.primaryEmailAddressId) throw new HttpError(403, 'Use the owner account.');
        const send = input.action === 'send';
        const allowed = await rateLimitShared('owner-proof:' + input.action + ':' + userId, {
            maxRequests: send ? 3 : 6, windowMs: 600_000,
        });
        if (!allowed) throw new HttpError(429, 'Too many attempts. Try again in 10 minutes.');
        const digest = (code: string) => createHash('sha256').update(JSON.stringify([userId, sessionId, address.id, code])).digest('hex');
        if (input.action === 'send') {
            const code = randomInt(10_000_000, 100_000_000).toString();
            await clerk.users.updateUserMetadata(userId, { privateMetadata: {
                skulbaseOwnerChallenge: { digest: digest(code), expires: Date.now() + 600_000 },
            } });
            await sendEmail({ to: BILLING_OWNER_EMAIL, subject: 'Verify your Skulbase owner dashboard',
                html: '<p>Enter this code on the Skulbase owner dashboard you opened.</p><h2>' + code +
                    '</h2><p>It expires in 10 minutes. Do not share it. If you did not request this, ignore this email.</p>' });
        } else {
            const challenge = user.privateMetadata.skulbaseOwnerChallenge as { digest?: string; expires?: number } | undefined;
            if (!challenge?.expires || challenge.expires <= Date.now() || challenge.digest !== digest(input.code)) {
                throw new HttpError(400, 'This code is incorrect or expired. Use the latest code.');
            }
            const previous = user.privateMetadata.skulbaseOwnerProofs;
            const retained = Array.isArray(previous)
                ? previous.filter(p => p?.address === address.id && p.session !== sessionId).slice(-4)
                : [];
            await clerk.users.updateUserMetadata(userId, { privateMetadata: {
                skulbaseOwnerChallenge: null,
                skulbaseOwnerProofs: [...retained, { session: sessionId, address: address.id }],
            } });
        }
        return NextResponse.json({ data: true }, {headers:{'Cache-Control':'private, no-store'}});
    } catch (err) {
        return errorResponse('owner email confirmation', err);
    }
}
