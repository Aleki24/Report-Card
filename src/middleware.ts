import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { safeInternalPath } from '@/lib/safe-redirect';

const isProtected = createRouteMatcher(['/dashboard(.*)', '/student(.*)', '/parent(.*)']);

export default clerkMiddleware(async (auth, request) => {
  const { userId, sessionClaims } = await auth();

  if (!userId && isProtected(request)) {
    const loginUrl = new URL('/login', request.url);
    // Keep the query string, not just the path: activation deep links carry
    // everything that matters in it (?role=STUDENT&code=... from an invite,
    // ?student=...&next=... from a report-card QR). Dropping it sent the user
    // back to a bare page with the context they arrived with silently gone.
    loginUrl.searchParams.set('redirect_url', request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(loginUrl);
  }

  if (userId) {
    const role = (sessionClaims as any)?.role;

    // Only redirect on the exact /login, /signup, or /activate page, NOT on sub-paths
    // like /login/factor-one, /login/sso-callback, /activate/callback, or /activate/process that need processing
    const pathname = request.nextUrl.pathname;
    // An invite or reset link (/activate?code=…) may be for someone else on
    // this device, often a learner on a parent's phone: the page offers to
    // sign out and use it, where a bounce here silently threw the code away.
    const carriesCode = pathname === '/activate' && request.nextUrl.searchParams.has('code');
    if ((pathname === '/login' || pathname === '/signup' || pathname === '/activate') && !carriesCode) {
      // Honour ?redirect_url= on this bounce too. It was previously dropped, so
      // an already-signed-in user who followed a link asking for a specific
      // page (the report-card QR page's "sign in to see your results", or this
      // middleware's own sign-in bounce above) silently landed on the generic
      // dashboard instead. Same-site paths only (see safeInternalPath), so
      // the param can't be used as an open redirect.
      const safeRequested = safeInternalPath(request.nextUrl.searchParams.get('redirect_url'), request.nextUrl.origin);
      const dest = safeRequested ?? (role === 'STUDENT' ? '/student/dashboard' : role === 'PARENT' ? '/parent' : '/dashboard');
      return NextResponse.redirect(new URL(dest, request.url));
    }

    // No further role-based redirects here: sessionClaims.role comes from the
    // Clerk JWT, which can lag behind the real role in the database (the same
    // reason auth-server.ts refuses to trust session claims alone). Bouncing
    // requests between /dashboard and /student based on a stale claim created
    // an infinite redirect loop against DashboardPage's client-side redirect
    // (which reads the DB-backed role and is authoritative). Each page/API
    // route already enforces its own role check server-side, so this is safe
    // to leave to the client.
  }

  return NextResponse.next();
}, {
  clockSkewInMs: 120000,
});

export const config = {
  matcher: [
    '/((?!learning-resources(?:/|$)|exams$|teacher-tools$|_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    '/__clerk/(.*)',
    '/(api|trpc)(.*)',
  ],
};
