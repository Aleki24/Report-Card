"use client";

import React, { useState, useEffect } from 'react';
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
        if (!loading && needsSchoolSetup && pathname !== '/dashboard/onboarding') {
            router.push('/dashboard/onboarding');
        } else if (isForbiddenPath) {
            router.replace(homePathForRole(role));
        }
    }, [loading, needsSchoolSetup, isForbiddenPath, pathname, role, router]);

    // Don't render sidebar and header if on onboarding page
    // (Its controls stay usable in preview: joining with an invite code is allowed.)
    if (pathname === '/dashboard/onboarding') {
        return <main data-preview-allow>{children}</main>;
    }

    return (
        <div className="school-workspace" style={{ minHeight: '100vh' }}>
            <Sidebar collapsed={collapsed} setCollapsed={setCollapsed} />

            <main className="dashboard-main" style={{
                '--sidebar-width': `${sidebarWidth}px`,
                display: 'flex', flexDirection: 'column',
            } as React.CSSProperties}>
                <div className="mx-auto w-full max-w-7xl empty:hidden"><PreviewBanner /><OwnerPendingNotice /><BillingNotice /></div>
                {isForbiddenPath
                    ? <ContentSkeleton />
                    : role === 'STUDENT' && studentRecordMissing ? <StudentRecordMissing /> : children}
            </main>
        </div>
    );
}
