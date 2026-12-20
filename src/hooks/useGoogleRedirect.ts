"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import { isClerkAPIResponseError } from '@clerk/nextjs/errors';

const failed = 'Could not start Google sign-in. Please try again or use another sign-in method.';

/** The browser can restore a page from its back/forward cache with buttons still disabled. */
export function useGoogleRedirect() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const stop = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => {
    function restored(event: PageTransitionEvent) {
      if (!event.persisted) return;
      stop();
      setLoading(false);
    }
    window.addEventListener('pageshow', restored);
    return () => { stop(); window.removeEventListener('pageshow', restored); };
  }, [stop]);

  const start = useCallback(async (redirect: () => Promise<unknown>) => {
    if (timer.current !== null) return;
    setLoading(true);
    setError(null);
    const id = window.setTimeout(() => {
      stop();
      setLoading(false);
      setError('Google sign-in took too long. Try another sign-in method.');
    }, 30_000);
    timer.current = id;
    try {
      await redirect();
      // The redirect may resolve just before navigation. Stay locked until we leave.
    } catch (error) {
      if (id !== timer.current) return;
      stop();
      setLoading(false);
      const code = isClerkAPIResponseError(error) && error.errors[0]?.code;
      setError(code === 'too_many_requests' ? 'Too many requests. Please wait before trying again.' : failed);
    }
  }, [stop]);

  return { start, loading, error, clearError: () => setError(null) };
}
