// Preview-only. Never merge this file or this branch's Vercel configs.
const expected = {
  "TOPMEDIA_SMS_API_KEY": "",
  "PAYMENT_SECRETS_ENCRYPTION_KEY": "",
  "CLERK_SECRET_KEY_PROD": "",
  "NEXT_PUBLIC_APP_URL": "https://app.invalid",
  "claude": "",
  "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY": "pk_test_Y2xlcmsuaW52YWxpZCQ",
  "CLERK_SECRET_KEY": "sk_test_disabled",
  "CLERK_WEBHOOK_SECRET": "",
  "NEXT_PUBLIC_CLERK_SIGN_IN_URL": "/login",
  "NEXT_PUBLIC_CLERK_SIGN_UP_URL": "/signup",
  "NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL": "/",
  "NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL": "/",
  "RESEND_API_KEY": "",
  "AT_API_KEY": "",
  "AT_SENDER_ID": "",
  "NEXT_PUBLIC_SUPABASE_URL": "https://supabase.invalid",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY": "synthetic-anon",
  "SUPABASE_SERVICE_ROLE_KEY": "synthetic-service",
  "NEXTAUTH_SECRET": "",
  "NEXTAUTH_URL": "https://app.invalid"
};
if (process.env.VERCEL_ENV !== 'preview' || process.env.VERCEL_GIT_COMMIT_REF !== 'isolation/r2-exam-82c186b-a7394' ||
    Object.keys(process.env).some(k => /^(R2_|SOURCE_S3_|STORAGE_APP_ORIGIN)/.test(k)) ||
    Object.entries(expected).some(([key,value]) => (process.env[key] ?? '') !== value)) {
    throw Error('Preview isolation check failed');
}
console.log('Preview isolation checks passed');
