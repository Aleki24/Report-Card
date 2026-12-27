import 'server-only';
import { ownerTag } from './owner';
import { objects } from './r2';

export const photoRoute = '/api/school/photos/';
export function photoReference(key: string) {
    const origin = new URL(process.env.STORAGE_APP_ORIGIN!);
    if (origin.protocol !== 'https:') throw Error('Invalid origin');
    return origin.origin + photoRoute + key;
}
export function privatePhoto(url: string, school: string) {
    if (!url.includes(photoRoute)) return null;
    const key = url.split(photoRoute)[1];
    return key.startsWith(school + '/') && /^[\w-]+\/[a-f0-9]{64}_[a-f0-9-]{36}\.(jpeg|png|gif|webp)$/.test(key)
        && photoReference(key) === url ? key : null;
}
export async function photoAllowed(url: string | undefined, prior: string | null, school: string, uploader: string) {
    if (!url || url === prior) return true;
    if (!url.includes(photoRoute)) return process.env.R2_PHOTOS !== 'true';
    const key = privatePhoto(url, school);
    if (!key?.startsWith(school + '/' + ownerTag(uploader) + '_')) return false;
    const meta = await objects('photos').head(key);
    return !!meta.ContentLength && meta.ContentLength <= 2097152 && meta.ContentType === 'image/' + key.split('.').pop();
}
