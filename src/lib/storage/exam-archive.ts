import 'server-only';
import { createHash } from 'node:crypto';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';

let client: S3Client | undefined;
function storage() {
    const { R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env;
    if (!R2_ENDPOINT || !/^https:\/\/[a-f0-9]{32}\.r2\.cloudflarestorage\.com\/?$/.test(R2_ENDPOINT) ||
        !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) throw Error('Invalid private archive configuration');
    return client ??= new S3Client({
        endpoint: R2_ENDPOINT, region: 'auto', forcePathStyle: true, maxAttempts: 1,
        credentials: {accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY},
    });
}

// Call only after the route has authorized the current paper and school.
export async function examArchive(school: string, path: string, limit: number): Promise<Blob | null> {
    if (process.env.R2_VERIFIED_ARCHIVE !== 'true' || process.env.R2_BUCKET !== 'skulbase' ||
        !school || !path.startsWith(school + '/') || !/^[\w./-]+\.pdf$/i.test(path) ||
        path.split('/').some(part => !part || part === '.' || part === '..')) return null;
    const [keyHash, fileHash] = (process.env.R2_EXAM_PIN ?? '').split(':');
    if (!fileHash || keyHash !== createHash('sha256').update(path).digest('hex')) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
        const result = await storage().send(new GetObjectCommand({
            Bucket: 'skulbase', Key: 'exam-papers/legacy/' + path,
        }), {abortSignal: controller.signal});
        if (result.ContentType !== 'application/pdf' || !result.ContentLength || result.ContentLength > limit ||
            result.ContentEncoding || !result.Body) throw Error('Invalid archive metadata');
        const bytes = await result.Body.transformToByteArray();
        if (bytes.length !== result.ContentLength || createHash('sha256').update(bytes).digest('hex') !== fileHash || Buffer.from(bytes.subarray(0,5)).toString() !== '%PDF-')
            throw Error('Invalid archive bytes');
        return new Blob([new Uint8Array(bytes)]);
    } catch {
        controller.abort();
        console.warn('Exam archive unavailable. Using original.');
        return null;
    } finally { clearTimeout(timer); }
}
