"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useUser, UserButton } from '@clerk/nextjs';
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
    const { user } = useUser();
    const ownerPage = pathname === PLATFORM_BILLING_PATH || pathname === '/dashboard/pending-schools';
    const ownerCandidate = user?.primaryEmailAddress?.emailAddress.toLowerCase() === BILLING_OWNER_EMAIL;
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

    const needsSchoolSetup = role === 'PENDING' || (role === 'ADMIN' && profile && schoolOnboardingCompleted === false);

    // Pages are only ever linked for the roles that can use them, but a typed
    // URL, bookmark or stale link could still open, say, Fees as a student and
    // show a page whose every request is refused. Send such visits home.
    const isForbiddenPath = !loading && !!role && !needsSchoolSetup && !canAccessPath(pathname, { role, can, hasModule });

    React.useEffect(() => {
        if (ownerPage) return;
        if (ownerCandidate && pathname === '/dashboard/onboarding') {
            const params = new URLSearchParams(window.location.search);
            if (!params.has('setup') && !params.has('join') && !params.has('next') && !params.has('code')) {
                router.replace(PLATFORM_BILLING_PATH);
                return;
            }
        }
        if (!loading && needsSchoolSetup && pathname !== '/dashboard/onboarding') {
            router.push('/dashboard/onboarding');
        } else if (isForbiddenPath) {
            router.replace(homePathForRole(role));
        }
    }, [loading, needsSchoolSetup, isForbiddenPath, pathname, role, router, ownerPage, ownerCandidate]);

    if (ownerPage && (needsSchoolSetup || !role)) {
        return <main className="school-workspace min-h-screen bg-background p-4 sm:p-8">
            <div className="mx-auto mb-5 flex max-w-7xl items-center justify-between">
                <Link className="text-sm text-primary" href="/dashboard/onboarding?setup=1">School setup</Link>
                <UserButton />
            </div>
            {children}
        </main>;
    }

    // Don't render sidebar and header if on onboarding page
    // (Its controls stay usable in preview: joining with an invite code is allowed.)
    if (pathname === '/dashboard/onboarding') {
        return <main data-preview-allow>{ownerShortcut}{children}</main>;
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
                    : role === 'STUDENT' && studentRecordMissing ? <StudentRecordMissing /> : children}
            </main>
        </div>
    );
}
