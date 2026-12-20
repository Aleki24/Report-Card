"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AuthenticateWithRedirectCallback } from '@clerk/nextjs';
import { AUTH_PRIMARY_BUTTON, AuthShell, AuthStatus } from '@/components/auth/AuthShell';

export function GoogleCallback({ invite = false }: { invite?: boolean }) {
  const [delayed, setDelayed] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setDelayed(true), 30_000);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <AuthShell title={invite ? 'Confirming your Google account' : 'Signing you in'} subtitle={delayed ? undefined : 'This only takes a moment.'}>
      {delayed ? (
        <AuthStatus tone="waiting" message="Google sign-in is taking longer than expected. You can wait or go back and try another method.">
          <Link className={AUTH_PRIMARY_BUTTON} href={invite ? '/activate' : '/login'}>
            {invite ? 'Back to activation' : 'Back to sign in'}
          </Link>
        </AuthStatus>
      ) : <AuthStatus tone="working" message="Checking your Google sign-in…" />}
      <AuthenticateWithRedirectCallback
        signInUrl={invite ? '/activate/process' : '/login'}
        signUpUrl={invite ? '/activate/process' : '/signup'}
        secondFactorUrl={invite ? '/activate/process' : '/login/verify'}
        continueSignUpUrl={invite ? '/activate/process' : '/signup/finish'}
        resetPasswordUrl="/forgot-password"
        signInFallbackRedirectUrl={invite ? '/activate/process' : '/dashboard'}
        signUpFallbackRedirectUrl={invite ? '/activate/process' : '/dashboard/onboarding'}
      />
    </AuthShell>
  );
}
