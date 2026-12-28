"use client";

import { PublicBooksLink } from '@/components/resources/PublicBooksLink';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useUser } from '@clerk/nextjs';
import { OwnerAccount } from '@/components/platform/OwnerAccount';
import { BILLING_OWNER_EMAIL, PLATFORM_BILLING_PATH } from '@/lib/school-billing';
import { usePathname, useRouter } from 'next/navigation';
import { Sidebar } from '@/components/layout/Sidebar';
import { useAuth } from '@/components/AuthProvider';
import { ContentSkeleton } from '@/components/dashboard/LoadingSkeleton';
import { canAccessPath } from '@/components/layout/sidebar/navItems';
import { homePathForRole } from '@/lib/roles';
import { PreviewBanner } from '@/components/preview/PreviewMode';
import { OwnerPendingNotice } from '@/components/platform/OwnerPendingNotice';
import { BillingNotice } from '@/components/billing/BillingNotice';
import { StudentRecordMissing } from '@/components/student/StudentRecordMissing';

const COLLAPSE_KEY = 'sidebar-collapsed';

export default function DashboardContent({ children }: { children: React.ReactNode }) {
    const router = useRouter();
    const pathname = usePathname();
    const { user, isLoaded } = useUser();
    const ownerPage = pathname === PLATFORM_BILLING_PATH || pathname === '/dashboard/pending-schools';
    const ownerCandidate = user?.primaryEmailAddress?.emailAddress.trim().toLowerCase() === BILLING_OWNER_EMAIL;
    const ownerShortcut = ownerCandidate
        && !ownerPage ? <Link href={PLATFORM_BILLING_PATH} className="mx-auto mb-4 flex w-full max-w-7xl items-center justify-between gap-3 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground">Owner dashboard <span>Subscriptions &amp; users →</span></Link> : null;
    const [collapsed, setCollapsedState] = useState(true);
    const { profile, role, schoolOnboardingCompleted, loading, can, hasModule, studentRecordMissing } = useAuth();

    useEffect(() => {
        // localStorage is client-only, so the persisted value can't seed
        // useState without a hydration mismatch; one post-mount sync is fine.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setCollapsedState((localStorage.getItem(COLLAPSE_KEY) ?? String(window.innerWidth < 1120)) === 'true');
    }, []);

    const setCollapsed = (val: boolean) => {
        setCollapsedState(val);
        localStorage.setItem(COLLAPSE_KEY, String(val));
    };

    const sidebarWidth = collapsed ? 80 : 260;

    const isLearningPath = /^\/(dashboard|student|parent)\/learning-resources(?:\/|$)/.test(pathname);
    const isLearningReader = /^\/(dashboard|student|parent)\/learning-resources\/read\//.test(pathname);
    const needsSchoolSetup = role === 'PENDING' || (role === 'ADMIN' && profile && schoolOnboardingCompleted === false);

    // Pages are only ever linked for the roles that can use them, but a typed
    // URL, bookmark or stale link could still open, say, Fees as a student and
    // show a page whose every request is refused. Send such visits home.
    const isForbiddenPath = !ownerPage && !loading && !!role && (!needsSchoolSetup || isLearningPath) && !canAccessPath(pathname, { role, can, hasModule });

    // Decide the destination before mounting a page with its own school redirects.
    const onboarding = pathname === '/dashboard/onboarding';
    const openOwner = ownerCandidate && !ownerPage && !isLearningPath &&
        (onboarding || (!loading && (needsSchoolSetup || !profile?.school_id)));

    React.useEffect(() => {
        if (!isLoaded || ownerPage || (ownerCandidate && loading)) return;
        if (openOwner) {
            router.replace(PLATFORM_BILLING_PATH);
        } else if (!loading && needsSchoolSetup && !onboarding && !isLearningPath) {
            router.replace('/dashboard/onboarding');
        } else if (isForbiddenPath) {
            router.replace(homePathForRole(role));
        }
    }, [isLoaded, ownerCandidate, loading, needsSchoolSetup, isForbiddenPath, onboarding, isLearningPath, role, router, ownerPage, openOwner]);

    if (!isLoaded || openOwner || (!ownerPage && (loading || (needsSchoolSetup && !onboarding && !isLearningPath)))) return <ContentSkeleton />;

    if (isLearningReader && !isForbiddenPath) return children;

    if (ownerPage || (isLearningPath && !isForbiddenPath && (needsSchoolSetup || (ownerCandidate && !profile?.school_id)))) {
        return <div key={user?.id} className="min-h-screen bg-background font-sans text-foreground [&_main_button]:min-h-10">
            <header className="border-b border-border bg-card">
                <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
                    <Link href={ownerCandidate ? PLATFORM_BILLING_PATH : '/dashboard/onboarding'} className="flex items-center gap-3" aria-label="Skulbase account dashboard">
                        <span className="text-xl font-extrabold tracking-tight text-primary">Skul<span className="text-green-600 dark:text-green-400">base</span></span>
                        <span className="border-l border-border pl-3 text-sm font-semibold text-muted-foreground">{ownerCandidate?'Owner':'My account'}</span>
                    </Link>
                    <div className="flex items-center gap-3"><Link href="/dashboard/learning-resources" className="text-sm font-semibold text-primary">My library</Link><OwnerAccount /></div>
                </div>
            </header>
            <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
        </div>;
    }

    // Don't render sidebar and header if on onboarding page
    // (Its controls stay usable in preview: joining with an invite code is allowed.)
    if (pathname === '/dashboard/onboarding') {
        return <main data-preview-allow>
            <div className="mx-auto max-w-3xl px-4 pt-5"><PublicBooksLink /></div>
            {children}
        </main>;
    }

    return (
        <div className="school-workspace" style={{ minHeight: '100vh' }}>
            <Sidebar collapsed={collapsed} setCollapsed={setCollapsed} />

            <main className="dashboard-main" style={{
                '--sidebar-width': `${sidebarWidth}px`,
                display: 'flex', flexDirection: 'column',
            } as React.CSSProperties}>
                <div className="mx-auto w-full max-w-7xl empty:hidden"><PreviewBanner />{pathname === '/dashboard' && ownerShortcut}<OwnerPendingNotice /><BillingNotice /></div>
                {isForbiddenPath
                    ? <ContentSkeleton />
                    : role === 'STUDENT' && studentRecordMissing && !isLearningPath ? <StudentRecordMissing /> : children}
            </main>
        </div>
    );
}
