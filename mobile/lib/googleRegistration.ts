import type { useSSO } from '@clerk/clerk-expo';

type GoogleResult = Awaited<ReturnType<ReturnType<typeof useSSO>['startSSOFlow']>>;
type Registration = NonNullable<GoogleResult['signUp']>;

/** Only finish the new account transferred by the current Google login. */
export async function completeGoogleProfile(
    registration: Registration,
    inviteUsername: string | undefined,
    usernameTaken: (error: unknown) => boolean,
) {
    if (registration.status !== 'missing_requirements' || !registration.missingFields.includes('username')) {
        return registration;
    }
    const stem = (registration.firstName ?? '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 14) || 'user';
    const preferred = inviteUsername?.trim();
    // This is a public label, never an authentication secret. Only retry a
    // generated suggestion. A school-issued username must stay recognizable.
    for (let attempt = 1; ; attempt++) {
        const username = preferred || stem + String(Math.floor(100000 + Math.random() * 900000));
        try {
            return await registration.update({ username });
        } catch (error) {
            if (preferred || attempt >= 3 || !usernameTaken(error)) throw error;
        }
    }
}
