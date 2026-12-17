"use client";

import React, { createContext, useContext, useState, useMemo, useEffect } from 'react';
import { useUser, useAuth as useClerkAuth, useClerk } from '@clerk/nextjs';
import type { UserRole } from '@/types';
import { resolveActiveRole } from '@/lib/roles';
import { BILLING_OWNER_EMAIL } from '@/lib/school-billing';
import { installPreviewFetch, uninstallPreviewFetch } from '@/lib/preview/preview-fetch';
import { DEMO_SCHOOL_NAME } from '@/lib/preview/demo-school';
import {
    DEFAULT_ACCESS, PREVIEW_ACCESS, accessChecks, parseClientAccess,
    type AccessChecks, type ClientAccess,
} from '@/lib/platform/client-access';

interface UserProfile {
    id: string;
    first_name: string;
    last_name: string;
    email: string;
    role: UserRole;
    is_active: boolean;
    school_id: string | null;
    /** Descriptive staff role (Bursar, Secretary, …) for non-teaching STAFF; null otherwise. */
    job_title?: string | null;
    /** Real profile photo (uploaded or copied from an OAuth provider like Google); null if Clerk would only show its auto-generated placeholder. */
    imageUrl: string | null;
}

export type { UserRole };

interface AuthContextType extends AccessChecks {
    /** Modules the school runs, and what this person's role and duties allow. */
    access: ClientAccess;
    user: { id: string; email: string } | null;
    profile: UserProfile | null;
    /** The effective role (active_role if switching, otherwise base role) */
    role: UserRole | null;
    /** The user's original/base role from the database (never changes on switch) */
    baseRole: UserRole | null;
    availableRoles: UserRole[];
    schoolName: string | null;
    schoolOnboardingCompleted: boolean | null;
    loading: boolean;
    signOut: () => Promise<void>;
    switchRole: (role: UserRole) => Promise<void>;
    devRoleOverride: UserRole | null;
    setDevRoleOverride: (role: UserRole | null) => void;
    /**
     * The account's school is waiting for approval, and it is exploring the
     * app on demo data meanwhile: reads show the demo school, and nothing can
     * be changed. The account itself stays PENDING on the server.
     */
    preview: boolean;
    /** In preview, the name of the school awaiting approval. */
    pendingSchoolName: string | null;
    /** A STUDENT account the school never enrolled in a class: no student page has data for it. */
    studentRecordMissing: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const DEFAULT_ROLES: UserRole[] = ['ADMIN', 'CLASS_TEACHER', 'SUBJECT_TEACHER', 'STUDENT'];

async function fetchRoles(): Promise<{ roles: UserRole[]; baseRole: UserRole | null }> {
    try {
        const res = await fetch('/api/auth/available-roles');
        if (!res.ok) return { roles: [], baseRole: null };
        const data = await res.json();
        if (!data.roles) return { roles: [], baseRole: null };
        const valid = data.roles.filter((r: string) => DEFAULT_ROLES.includes(r as UserRole));
        return {
            roles: valid,
            baseRole: data.baseRole || null,
        };
    } catch {
        return { roles: [], baseRole: null };
    }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const { userId, sessionId, isLoaded } = useClerkAuth();
    const { user, isLoaded: userLoaded } = useUser();
    const [attempt, setAttempt] = useState(0);
    const signedOut = isLoaded && userLoaded && !userId && !user;
    useEffect(() => {
        if (signedOut) window.location.replace('/login?redirect_url=' + encodeURIComponent(window.location.pathname + window.location.search));
    }, [signedOut]);

    if (!isLoaded || !userLoaded || !userId || user?.id !== userId) {
        return <p role="status" className="p-6 text-sm text-muted-foreground">Checking your session…</p>;
    }

    // A session change discards the previous account, its permissions and its preview.
    return <AccountSession key={JSON.stringify([userId, sessionId, attempt])} userId={userId} retry={() => setAttempt(n => n + 1)}>
        {children}
    </AccountSession>;
}

function AccountSession({ children, userId, retry }: { children: React.ReactNode; userId: string; retry: () => void }) {
    const { user: clerkUser } = useUser();
    const clerk = useClerk();
    const email = clerkUser?.primaryEmailAddress?.emailAddress ?? clerkUser?.emailAddresses[0]?.emailAddress ?? '';
    const imageUrl = clerkUser?.hasImage ? clerkUser.imageUrl : null;
    const firstName = clerkUser?.firstName ?? '';
    const lastName = clerkUser?.lastName ?? '';
    const [failure, setFailure] = useState('');

    const [profile, setProfile] = useState<UserProfile | null>(null);
    const [schoolName, setSchoolName] = useState<string | null>(null);
    const [schoolOnboardingCompleted, setSchoolOnboardingCompleted] = useState<boolean | null>(null);
    const [availableRoles, setAvailableRoles] = useState<UserRole[]>([]);
    const [baseRole, setBaseRole] = useState<UserRole | null>(null);
    const [devRoleOverride, setDevRoleOverride] = useState<UserRole | null>(null);
    const [isProfileLoading, setIsProfileLoading] = useState<boolean>(true);
    const [preview, setPreview] = useState(false);
    const [pendingSchoolName, setPendingSchoolName] = useState<string | null>(null);
    const [studentRecordMissing, setStudentRecordMissing] = useState(false);
    const [access, setAccess] = useState<ClientAccess>(DEFAULT_ACCESS);

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        let installedPreview = false;
        const load = async () => {
            const res = await fetch('/api/auth/me', { signal, cache: 'no-store' });
            const data = await res.json().catch(() => null);
            if (signal.aborted) return;
            if (data?.code === 'ACCOUNT_DEACTIVATED') {
                setFailure('This account has been deactivated. Contact your school administrator.');
                await clerk.signOut({ redirectUrl: '/login?deactivated=1' });
                return;
            }
            const u = data?.profile ?? data?.user;
            // Never guess a student's or an administrator's role from a stale session.
            if (!res.ok || !u?.role || u.id !== userId || u.is_active === false) {
                setFailure(res.status === 401 ? 'Your session has expired. Sign in again.' : 'Could not load your school account. Check your connection and retry.');
                return;
            }
            const inPreview = email.trim().toLowerCase() !== BILLING_OWNER_EMAIL
                && u.role === 'PENDING' && data.schoolApprovalStatus === 'PENDING_APPROVAL';
            if (inPreview) {
                installPreviewFetch();
                installedPreview = true;
            }
            const base: UserRole = inPreview ? 'ADMIN' : u.role;
            setProfile({
                id: userId, first_name: u.first_name || firstName, last_name: u.last_name || lastName,
                email: u.email || email, role: resolveActiveRole(base, data.activeRole) || base,
                is_active: true, school_id: u.school_id || null, job_title: u.job_title ?? null, imageUrl,
            });
            setBaseRole(base);
            setPreview(inPreview);
            setAccess(inPreview ? PREVIEW_ACCESS : parseClientAccess(data.access));
            setPendingSchoolName(inPreview ? data.schoolName ?? null : null);
            setSchoolName(inPreview ? DEMO_SCHOOL_NAME : data.schoolName ?? null);
            setSchoolOnboardingCompleted(inPreview || (data.schoolOnboardingCompleted ?? null));
            setStudentRecordMissing(!inPreview && data.studentRecordMissing === true);
            setIsProfileLoading(false);
            // Wait for first-login provisioning before requesting role switches.
            if (!inPreview) {
                const { roles } = await fetchRoles();
                if (!signal.aborted) setAvailableRoles(roles);
            }
        };
        void load().catch(() => {
            if (!signal.aborted) setFailure(previous => previous || 'Could not load your account. Check your connection and retry.');
        });
        return () => {
            controller.abort();
            if (installedPreview) uninstallPreviewFetch();
        };
    }, [userId, email, firstName, lastName, imageUrl, clerk]);

    const checks = useMemo(() => accessChecks(access), [access]);

    const value = useMemo<AuthContextType>(() => ({
        access,
        ...checks,
        user: { id: userId, email },
        profile,
        role: (process.env.NODE_ENV !== 'production' && devRoleOverride) || profile?.role || null,
        baseRole,
        availableRoles,
        schoolName,
        schoolOnboardingCompleted,
        loading: isProfileLoading,
        signOut: () => clerk.signOut(),
        switchRole: async (role: UserRole) => {
            if (!userId) return;
            const res = await fetch('/api/auth/switch-role', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ role, userId }),
            });
            if (res.ok) window.location.reload();
        },
        devRoleOverride,
        setDevRoleOverride,
        preview,
        pendingSchoolName,
        studentRecordMissing,
    }), [access, checks, preview, pendingSchoolName, studentRecordMissing, userId, email, profile, baseRole, devRoleOverride, clerk, isProfileLoading, schoolName, schoolOnboardingCompleted, availableRoles]);

    if (failure) return <main className="mx-auto max-w-md space-y-4 p-6">
        <p role="alert">{failure}</p>
        <div className="flex gap-2">
            <button className="btn-primary" onClick={retry}>Retry</button>
            <button className="btn-secondary" onClick={() => void clerk.signOut({ redirectUrl: '/login' })}>Sign out</button>
        </div>
    </main>;
    if (isProfileLoading) return <p role="status" className="p-6 text-sm text-muted-foreground">Loading your account…</p>;
    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error('useAuth must be used within AuthProvider');
    return ctx;
}
