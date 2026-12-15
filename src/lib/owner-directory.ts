export const OWNER_PAGE_SIZE = 25;
export const VERIFY_OWNER = 'Verify your owner email to continue.';
export type Member = {
    name: string;
    email: string | null;
    role: string;
    active: boolean;
    lastLogin: number | 'unlinked' | 'never' | 'unavailable';
};
export type Directory = { members: Member[]; total: number };
export const directoryUrl = (schoolId: string, page: number, search: string) =>
    '/api/platform/billing/users?school=' + encodeURIComponent(schoolId) + '&page=' + page + '&q=' + encodeURIComponent(search.trim());

export function loginLabel(value: Member['lastLogin']) {
    if (value === 'unlinked') return 'No linked sign-in';
    if (value === 'never') return 'No sign-in recorded';
    if (value === 'unavailable') return 'History unavailable';
    return new Date(value).toLocaleString('en-KE', {
        timeZone:'Africa/Nairobi', year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',
    }) + ' EAT';
}
