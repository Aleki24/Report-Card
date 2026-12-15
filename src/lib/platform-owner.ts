import { VERIFY_OWNER } from '@/lib/owner-directory';
import { BILLING_OWNER_EMAIL } from '@/lib/school-billing';
import { createClerkClient } from '@clerk/nextjs/server';
import { platformOwnerEmails } from '@/lib/school-approval';

/**
 * Ways Clerk marks an email address as verified that prove the person
 * controls the inbox: a code or link sent to it, an invitation sent to it,
 * or a Google (or other OAuth) sign-in for it. Addresses the server created
 * itself (sign-up, invite activation) are marked verified with the "admin"
 * strategy without any proof, so they are not enough.
 */
function provesInbox(strategy: string | null | undefined): boolean {
    return strategy === 'email_code' || strategy === 'email_link' || strategy === 'ticket' || !!strategy?.startsWith('from_oauth_');
}

/** Clerk user ids listed in PLATFORM_OWNER_USER_IDS (comma separated). */
function ownerUserIds(): string[] {
    return (process.env.PLATFORM_OWNER_USER_IDS ?? '').split(',').map(v => v.trim()).filter(Boolean);
}

/**
 * Whether this signed-in Clerk user is the platform owner, who approves new
 * schools. Either their user id is listed in PLATFORM_OWNER_USER_IDS, or one
 * of the owner's email addresses is on their Clerk account and was proven to
 * be theirs (see provesInbox). Matching the email stored in our users table
 * is not enough: anyone can type an address when signing up or activating.
 */
export async function isPlatformOwner(userId: string, sessionId?: string | null): Promise<boolean> {
    if (ownerUserIds().includes(userId)) return true;
    const owners = new Set(platformOwnerEmails().map(e => e.trim().toLowerCase()));
    const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
    const user = await clerk.users.getUser(userId);
    return hasBillingAccess(user, sessionId) || user.emailAddresses.some(address =>
        owners.has(address.emailAddress.trim().toLowerCase())
        && address.verification?.status === 'verified'
        && provesInbox(address.verification.strategy),
    );
}

type ClerkUser = Awaited<ReturnType<ReturnType<typeof createClerkClient>['users']['getUser']>>;

export function ownerAddress(user: ClerkUser) {
    return user.emailAddresses.find(a => a.emailAddress.trim().toLowerCase() === BILLING_OWNER_EMAIL);
}

/** An earlier school-created address can carry Clerk's admin verification.
 * Check a verified Google identity or a fresh inbox proof for this session. */
export function hasBillingAccess(user: ClerkUser, sessionId?: string | null) {
    const address = ownerAddress(user);
    if (!address) return false;
    if (address.verification?.status === 'verified' && provesInbox(address.verification.strategy)) return true;
    if (user.externalAccounts?.some(a =>
        ['google','oauth_google'].includes(a.provider) && a.verification?.status === 'verified'
        && a.emailAddress?.trim().toLowerCase() === BILLING_OWNER_EMAIL)) return true;
    const proofs = user.privateMetadata?.skulbaseOwnerProofs;
    return !!sessionId && address.id === user.primaryEmailAddressId && Array.isArray(proofs)
        && proofs.some(proof => proof?.session === sessionId && proof.address === address.id);
}

export async function requirePlatformOwner(): Promise<string> {
    const { auth } = await import('@clerk/nextjs/server');
    const { HttpError } = await import('@/lib/platform/access');
    const { userId, sessionId } = await auth();
    if (!userId) throw new HttpError(401, 'Sign in again to open your dashboard.');
    const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
    const user = await clerk.users.getUser(userId);
    if (hasBillingAccess(user, sessionId)) return userId;
    if (user.primaryEmailAddressId && ownerAddress(user)?.id === user.primaryEmailAddressId) {
        throw new HttpError(403, VERIFY_OWNER);
    }
    throw new HttpError(403, 'Only the subscription owner can do this.');
}
