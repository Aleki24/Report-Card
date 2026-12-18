import type { SupabaseClient } from '@supabase/supabase-js';
import { randomInt } from 'node:crypto';

/** Display names can repeat. A username is a global sign-in identifier. */
export function usernameCandidate(base: string, retry: number): string {
    const suffix = retry ? String(randomInt(10000, 1000000)) : '';
    return base.slice(0, 40 - suffix.length) + suffix;
}

export async function insertInvitedUser(
    db: SupabaseClient, base: string, row: Record<string, unknown>,
) {
    for (let round = 0; round < 8; round++) {
        const username = usernameCandidate(base, round);
        const { data, error } = await db.from('users').select('id').ilike('username', username).limit(1);
        if (error) throw error;
        if (data?.length) continue;
        const result = await db.from('users').insert({ ...row, username });
        // A concurrent invite can win after our check. Retry only the login collision.
        if (result.error?.code === '23505' && /users_username_key/.test(result.error.message)) continue;
        return { username, error: result.error };
    }
    throw new Error('Unable to allocate a sign-in username.');
}

/** Match the import and payment rules. Leading zeros remain significant. */
export async function admissionInUse(db: SupabaseClient, schoolId: string, number: string, exceptId?: string) {
    const pattern = number.trim().replace(/([\\%_])/g, '\\$1');
    let query = db.from('students').select('id, admission_number').eq('school_id', schoolId).ilike('admission_number', pattern);
    if (exceptId) query = query.neq('id', exceptId);
    const { data, error } = await query;
    if (error) throw error;
    return data?.some(row => String(row.admission_number).trim().toLowerCase() === number.trim().toLowerCase()) ?? false;
}

export const DUPLICATE_ADMISSION = 'This admission number belongs to another learner at this school. Check the register or enter a different number.';

export function canJoinSchool(profile: { role: string; school_id: string | null; is_active: boolean }, schoolId: string) {
    return profile.is_active === true && profile.role === 'PENDING' && (!profile.school_id || profile.school_id === schoolId);
}

export function validInviteTarget(
    invite: { school_id: string; user_id: string; role: string },
    account: { id: string; role: string; school_id: string | null; is_active: boolean },
    passwordReset = false,
) {
    if (!account.school_id || invite.school_id !== account.school_id || invite.user_id !== account.id || invite.role !== account.role) return false;
    // Only a first-time invitation may move assignments onto a new login.
    if (account.id.startsWith('user_')) return passwordReset && account.is_active === true;
    // Some older learners have an active roll entry with a placeholder UUID
    // and no Clerk login. A freshly issued school invite is their first login.
    return (!account.is_active || account.role === 'STUDENT') && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(account.id);
}
