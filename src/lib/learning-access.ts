import 'server-only';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createSupabaseAdmin } from '@/lib/supabase-admin';

export async function learningEntitlement(account: string) {
  const { data, error } = await createSupabaseAdmin().rpc('learning_pdf_until', { p_account: account });
  if (error) throw new Error('Entitlement unavailable');
  if (typeof data !== 'string') return null;
  return { account, active: true, expiresAt: Date.parse(data) };
}

// Dedicated read-only credentials. Never use the exam archive client or the AWS credential chain.
export async function readLearningPdf(key: string): Promise<ArrayBuffer> {
  const { LEARNING_R2_ACCOUNT: account, LEARNING_R2_BUCKET: bucket,
    LEARNING_R2_READ_ID: accessKeyId, LEARNING_R2_READ_SECRET: secretAccessKey } = process.env;
  if (!account || !/^[a-f0-9]{32}$/.test(account) || !bucket || !/^[a-z0-9-]{3,63}$/.test(bucket)
      || !accessKeyId || !secretAccessKey ||
      !/^learning\/1\.0\.0-rc\.5\.3\/g10-(core-mathematics|computer-studies)\.pdf$/.test(key)) {
    throw new Error('Private object unavailable');
  }
  const client = new S3Client({ region: 'auto', endpoint: 'https://' + account + '.r2.cloudflarestorage.com',
    credentials: { accessKeyId, secretAccessKey }, forcePathStyle: true, maxAttempts: 1 });
  try {
    const obj = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }),
      { abortSignal: AbortSignal.timeout(15000) });
    if (!obj.Body || obj.ContentType !== 'application/pdf' || !obj.ContentLength || obj.ContentLength > 32_000_000)
      throw new Error('Invalid PDF');
    return Uint8Array.from(await obj.Body.transformToByteArray()).buffer;
  } finally {
    client.destroy();
  }
}
