import 'server-only';
import { S3Client, GetObjectCommand, PutObjectCommand, HeadObjectCommand, DeleteObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export const buckets = ['photos', 'assignment-files', 'exam-papers', 'study-note-files'] as const;
export type Bucket = typeof buckets[number];
function required(name: string) {
    const value = process.env[name];
    if (!value) throw new Error('Missing storage configuration: ' + name);
    return value;
}

export function client(source = false) {
    const prefix = source ? 'SOURCE_S3_' : 'R2_';
    const endpoint = new URL(required(prefix + 'ENDPOINT'));
    if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash || endpoint.protocol !== 'https:' || !(source ? /^[a-z0-9]+\.storage\.supabase\.co$/.test(endpoint.hostname)
        : /^[a-f0-9]{32}(\.eu)?\.r2\.cloudflarestorage\.com$/.test(endpoint.hostname))) throw new Error('Invalid storage endpoint');
    return new S3Client({
        endpoint: endpoint.href, forcePathStyle: true, region: source ? required('SOURCE_S3_REGION') : 'auto',
        maxAttempts: 3, requestChecksumCalculation: 'WHEN_REQUIRED',
        credentials: { accessKeyId: required(prefix + 'ACCESS_KEY_ID'), secretAccessKey: required(prefix + 'SECRET_ACCESS_KEY') },
    });
}
let connection: S3Client;
export function objects(bucket: Bucket, s3 = connection ??= client(), physical = required('R2_BUCKET')) {
    if (!buckets.includes(bucket)) throw new Error('Unknown bucket');
    const base = { Bucket: physical };
    const target = (key: string) => {
        if (!key || key.split('/').some(p => p === '.' || p === '..') || Buffer.byteLength(bucket + '/' + key) > 1024)
            throw new Error('Unsafe or oversized object key');
        return { ...base, Key: bucket + '/' + key };
    };
    return {
        head: (key: string) => s3.send(new HeadObjectCommand(target(key))),
        get: (key: string) => s3.send(new GetObjectCommand(target(key))),
        delete: (key: string) => s3.send(new DeleteObjectCommand(target(key))),
        list: (prefix = '', token?: string) => s3.send(new ListObjectsV2Command({
            ...base, Prefix: bucket + '/' + prefix, ContinuationToken: token,
        })),
        put: (key: string, Body: Uint8Array, ContentType: string, Metadata?: Record<string,string>) =>
            s3.send(new PutObjectCommand({ ...target(key), Body, ContentType, Metadata, IfNoneMatch: '*', CacheControl: 'private, no-store' })),
        signGet: (key: string) => getSignedUrl(s3, new GetObjectCommand(target(key)), { expiresIn: 120 }),
        async signPut(key: string, type: string, size: number) {
            const headers = { 'Content-Type': type, 'If-None-Match': '*', 'Cache-Control': 'private, no-store' };
            const uploadUrl = await getSignedUrl(s3, new PutObjectCommand({
                ...target(key), ContentType: type, ContentLength: size, CacheControl: headers['Cache-Control'], IfNoneMatch: '*',
            }), { expiresIn: 180, signableHeaders: new Set(['content-type','content-length','if-none-match','cache-control']) });
            return { uploadUrl, headers, protocol: 'raw-v2' as const, type };
        },
    };
}
export async function readBytes(bucket: Bucket, key: string, limit: number) {
    const res = await objects(bucket).get(key);
    if (!res.Body || !res.ContentLength || res.ContentLength > limit) {
        if (res.Body && 'destroy' in res.Body) res.Body.destroy();
        throw new Error('Invalid object size');
    }
    const bytes = await res.Body.transformToByteArray();
    if (bytes.length !== res.ContentLength) throw new Error('Incomplete object');
    return Buffer.from(bytes);
}

// Only for rows resolved and authorized by the exam or study handlers. Never
// fall back on errors for R2-native keys or consult an unverified archive.
export async function historical(bucket: 'exam-papers' | 'study-note-files', path: string, limit: number) {
    if (process.env.R2_VERIFIED_ARCHIVE !== 'true') return null;
    try {
        return new Blob([await readBytes(bucket, 'legacy/' + path, limit)]);
    } catch (error) {
        if ((error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404) return null;
        throw error;
    }
}
