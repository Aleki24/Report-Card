import 'server-only';
import { fileTypeFromBuffer } from 'file-type';
import { attachmentTypeOf } from '../attachments';
import { ownerTag } from './owner';
import { objects, readBytes } from './r2';

const route = '/api/school/attachments/';
export function reference(key: string) {
    const origin = new URL(process.env.STORAGE_APP_ORIGIN!);
    if (origin.protocol !== 'https:') throw Error('Invalid storage origin');
    return origin.origin + route + key;
}
export function homeworkKey(path: string, school: string) {
    const key = path.slice(route.length);
    if (!path.startsWith(route + school + '/') ||
        !/^[\w-]+\/[a-f0-9]{64}\/\d{1,8}\/[0-9a-f-]{36}\/[\w-]+\.[a-z0-9]+$/.test(key) || !attachmentTypeOf(key)) return null;
    return key;
}
export async function claimHomework(url: string | null, school: string, user: string, previous?: string | null) {
    if (!url || url === previous) return true;
    const parsed = new URL(url);
    if (!parsed.pathname.startsWith(route))
        return process.env.R2_HOMEWORK !== 'true' && parsed.protocol === 'https:' && !parsed.hostname.endsWith('.r2.cloudflarestorage.com');
    const key = homeworkKey(parsed.pathname, school);
    if (!key || reference(key) !== url) return false;
    const [, owner, length] = key.split('/');
    const size = Number(length);
    if (owner !== ownerTag(user) || !size || size > 10 * 1024 * 1024) return false;
    const type = attachmentTypeOf(key)!;
    const bytes = await readBytes('assignment-files', 'pending/' + key, size);
    if (size !== bytes.length) return false;
    if (type === 'text/plain') {
        if (bytes.includes(0)) return false;
        try { new TextDecoder('utf8', { fatal: true }).decode(bytes); } catch { return false; }
    } else {
        const detected = await fileTypeFromBuffer(bytes);
        if (detected?.mime !== type && !(detected?.ext === 'cfb' && /\.(doc|ppt|xls)$/.test(key))) return false;
    }
    const store = objects('assignment-files');
    try { await store.put(key, bytes, type); }
    catch (err) {
        if ((err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode !== 412 ||
            !(await readBytes('assignment-files', key, size)).equals(bytes)) throw err;
    }
    return true;
}
