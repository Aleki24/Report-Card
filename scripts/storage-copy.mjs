// Node 24, --conditions=react-server. Uses only supported S3 operations.
import { ListBucketsCommand, ListObjectsV2Command, GetObjectCommand } from '@aws-sdk/client-s3';
import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';
import { buckets, client, objects } from '../src/lib/storage/r2.ts';

async function digest(response, size, collect) {
    const hash = createHash('sha256');
    const chunks = [];
    let count = 0;
    for await (const chunk of response.Body) {
        count += chunk.length;
        if (count > size) throw Error('size conflict');
        hash.update(chunk);
        if (collect) chunks.push(chunk);
    }
    if (count !== size) throw Error('incomplete');
    return { sha: hash.digest('hex'), bytes: Buffer.concat(chunks) };
}

export async function migrate(source, destination, record) {
    const totals = {};
    for (const { Name: bucket } of (await source.send(new ListBucketsCommand())).Buckets) {
        if (!buckets.includes(bucket)) throw Error('unmapped bucket');
        const target = destination?.(bucket);
        const total = totals[bucket] = { count: 0, bytes: 0 };
        let token;
        do {
            const page = await source.send(new ListObjectsV2Command({ Bucket: bucket, ContinuationToken: token }));
            for (const { Key, Size, ETag, LastModified } of page.Contents ?? []) {
                const key = 'legacy/' + Key;
                const row = { bucket, Key, Size, ETag, LastModified, destination: bucket + '/' + key };
                if (target) {
                    if (!ETag || Size > 16 * 1024 * 1024 || Key.split('/').some(s => ['.','..'].includes(s))) throw Error('review source');
                    const original = await source.send(new GetObjectCommand({ Bucket: bucket, Key, IfMatch: ETag }));
                    const { sha, bytes } = await digest(original, Size, true);
                    const { ContentType = 'application/octet-stream', Metadata, CacheControl, ContentDisposition, ContentEncoding } = original;
                    Object.assign(row, { sha, ContentType, Metadata, CacheControl, ContentDisposition, ContentEncoding });
                    if (ContentEncoding) throw Error('encoded source requires review');
                    try {
                        await target.put(key, bytes, ContentType, Metadata);
                    } catch (e) {
                        if (e.$metadata?.httpStatusCode !== 412) throw e;
                    }
                    const copy = await target.get(key);
                    const check = await digest(copy, Size, false);
                    if (check.sha !== sha || copy.ContentType !== ContentType ||
                        Object.entries(Metadata ?? {}).some(([k,v]) => copy.Metadata?.[k] !== v)) throw Error('destination conflict');
                }
                await record(row);
                total.count++;
                total.bytes += Size;
            }
            token = page.NextContinuationToken;
            if (page.IsTruncated && !token) throw Error('incomplete page');
        } while (token);
    }
    return totals;
}

if (import.meta.main) {
    try {
        const [, , path, mode] = process.argv;
        if (!path || (mode && mode !== '--copy-approved')) throw Error('invalid arguments');
        const manifest = await open(path, 'wx', 0o600);
        try {
            console.log(await migrate(client(true), mode ? b => objects(b) : null, async row => {
                await manifest.writeFile(JSON.stringify(row) + '\n');
                await manifest.sync();
            }));
        } finally { await manifest.close(); }
    } catch {
        console.error('Inventory or verification failed. Keep the restricted partial manifest and investigate before retrying.');
        process.exitCode = 1;
    }
}
