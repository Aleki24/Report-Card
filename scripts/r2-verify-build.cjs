const { createHash } = require('node:crypto');
const { S3Client, ListObjectsV2Command, GetObjectCommand } = require('@aws-sdk/client-s3');
const hash = data => createHash('sha256').update(data).digest('hex');
async function verify(env, connect = opts => new S3Client(opts)) {
    const { R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_ENDPOINT, R2_BUCKET, R2_EXAM_PIN } = env;
    if (env.VERCEL_ENV !== 'production' || env.STORAGE_APP_ORIGIN !== 'https://skulbase.com' ||
        env.R2_VERIFIED_ARCHIVE || env.R2_HOMEWORK || env.R2_EXAMS || env.R2_STUDY || env.R2_PHOTOS ||
        R2_BUCKET !== 'skulbase' || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY ||
        !/^https:\/\/[a-f0-9]{32}\.r2\.cloudflarestorage\.com\/?$/.test(R2_ENDPOINT) ||
        !/^[a-f0-9]{64}:[a-f0-9]{64}$/.test(R2_EXAM_PIN)) return false;
    const [name, digest] = R2_EXAM_PIN.split(':');
    const client = connect({region:'auto', endpoint:R2_ENDPOINT, forcePathStyle:true, maxAttempts:1,
        credentials:{accessKeyId:R2_ACCESS_KEY_ID, secretAccessKey:R2_SECRET_ACCESS_KEY}});
    const Prefix='exam-papers/legacy/';
    const Bucket=R2_BUCKET;
    const abortSignal=AbortSignal.timeout(12000);
    try {
        const page=await client.send(new ListObjectsV2Command({Bucket,Prefix,MaxKeys:2}),{abortSignal});
        if (page.IsTruncated || page.Contents?.length !== 1) return false;
        const {Key,Size,ETag}=page.Contents[0];
        if (!Key?.startsWith(Prefix) || Size!==270888 || !ETag) return false;
        const path=Key.slice(Prefix.length);
        if (hash(path)!==name || !/^[\w-]+\/[\w.\/-]+\.pdf$/i.test(path) ||
            path.split('/').some(p=>!p||p==='.'||p==='..')) return false;
        const result=await client.send(new GetObjectCommand({Bucket,Key,IfMatch:ETag}),{abortSignal});
        if (result.ContentLength!==Size || result.ContentType!=='application/pdf' || result.ContentEncoding ||
            result.CacheControl!=='private, no-store') return false;
        const bytes=await result.Body.transformToByteArray();
        return bytes.length===Size && hash(bytes)===digest && Buffer.from(bytes.subarray(0,5)).toString()==='%PDF-';
    } finally { client.destroy(); }
}
if (require.main===module) {
    verify(process.env).catch(()=>false).then(ok=>{
        console.log(ok?'Pinned archive build verification passed':'Archive verification failed. Deployment blocked.');
        if (!ok) process.exitCode=1;
    });
}
module.exports=verify;
