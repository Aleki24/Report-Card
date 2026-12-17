import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { accessChecks, parseClientAccess, type AccessChecks, type ClientAccess } from '@shared/platform/client-access';
import { useAuth, useUser } from '@clerk/clerk-expo';
import { ApiError, useApi } from './api';
import { readStored, useCacheKey, writeCache } from './queryCache';
import { errorMessage } from './format';
import { resolveEffectiveRole, type UserRole, type Viewer } from './roles';
import type { CurrentUserProfile, MeResponse } from './types';

interface UserContextValue extends AccessChecks {
    loading: boolean;
    error: string | null;
    /** True when the backend locked this account out (ACCOUNT_DEACTIVATED). */
    deactivated: boolean;
    profile: CurrentUserProfile | null;
    /** The role this account acts as — a subject teacher may act as class teacher. */
    role: UserRole | null;
    /** The stored role, before any class-teacher switch. */
    baseRole: UserRole | null;
    schoolName: string | null;
    schoolLogoUrl: string | null;
    /** The person's photo, if they have one. */
    avatarUrl: string | null;
    /** No school yet, or an admin whose school setup is unfinished — show onboarding (the web's /dashboard/onboarding). */
    needsOnboarding: boolean;
    /** A student account with no class record yet — the school has to enrol it before any student screen works. */
    studentRecordMissing: boolean;
    /** Modules the school runs and what this person's role and duties allow (the web's `/api/auth/me` access). */
    access: ClientAccess;
    /** Role plus access checks, for `canAccessStaffScreen` and friends. */
    viewer: Viewer;
    reload: () => void;
}

const UserContext = createContext<UserContextValue | undefined>(undefined);

export function UserProvider({ children }: { children: React.ReactNode }) {
    const api = useApi();
    const { user } = useUser();
    const { userId } = useAuth();
    const [me, setMe] = useState<MeResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [deactivated, setDeactivated] = useState(false);

    // /api/auth/me resolves the real role from the database rather than the
    // possibly-stale Clerk JWT claim, the same way the web's AuthProvider does.
    // Later reloads (after a module switch) refresh in place instead of
    // blanking the app behind a loading screen.
    const loaded = useRef(false);
    const latest = useRef(0);
    const onboarding = useRef(false);
    const ck = useCacheKey('/api/auth/me');
    const load = useCallback(() => {
        const request = ++latest.current;
        const current = () => request === latest.current;
        if (!loaded.current) setLoading(true);
        setError(null);
        // A cached profile is only an offline fallback. It must never decide
        // onboarding, permissions or the next screen before a fresh login.
        api.get<MeResponse>('/api/auth/me')
            .then((res) => {
                if (!current()) return;
                if (!res?.profile?.role || res.profile.id !== userId) {
                    throw new ApiError('Your account could not be confirmed. Sign in again.', 401);
                }
                loaded.current = true;
                onboarding.current = res.profile.role === 'PENDING' || !res.schoolOnboardingCompleted;
                setMe(res);
                setDeactivated(false);
                writeCache(ck, res);
            })
            .catch(async (err: unknown) => {
                if (!current()) return;
                const locked = err instanceof ApiError && err.code === 'ACCOUNT_DEACTIVATED';
                setDeactivated(locked);
                if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
                    loaded.current = false;
                    writeCache(ck, null);
                    setMe(null);
                    setError(errorMessage(err, 'Sign in again to continue.'));
                    return;
                }
                const saved = !loaded.current && err instanceof ApiError && err.status === 0
                    ? await readStored<MeResponse>(ck).catch(() => null) : null;
                if (!current()) return;
                if (saved?.profile?.id && saved.profile.id === userId && saved.profile.role !== 'PENDING' && saved.profile.school_id && saved.schoolOnboardingCompleted) {
                    loaded.current = true;
                    setMe(saved);
                } else if (!loaded.current || onboarding.current) {
                    setError(errorMessage(err, 'Failed to load your account'));
                }
            })
            .finally(() => { if (current()) setLoading(false); });
    }, [api, ck, userId]);

    useEffect(() => {
        load();
        return () => { latest.current++; };
    }, [load]);

    const baseRole = me?.profile.role ?? null;
    const role = resolveEffectiveRole(baseRole, me?.activeRole);
    const access = useMemo(() => parseClientAccess(me?.access), [me]);
    const checks = useMemo(() => accessChecks(access), [access]);
    const viewer = useMemo<Viewer>(() => ({ role, can: checks.can, hasModule: checks.hasModule }), [role, checks]);
    const value: UserContextValue = {
        loading,
        error,
        deactivated,
        profile: me?.profile ?? null,
        role,
        baseRole,
        schoolName: me?.schoolName ?? null,
        schoolLogoUrl: me?.schoolLogoUrl ?? null,
        // A picture just changed on this phone shows before the server catches up.
        avatarUrl: (user?.hasImage ? user.imageUrl : null) ?? me?.avatarUrl ?? null,
        needsOnboarding: !!me && (baseRole === 'PENDING' || !me.profile.school_id || (baseRole === 'ADMIN' && !me.schoolOnboardingCompleted)),
        studentRecordMissing: baseRole === 'STUDENT' && me?.studentRecordMissing === true,
        access,
        viewer,
        ...checks,
        reload: load,
    };

    return <UserContext.Provider value={value}>{children}</UserContext.Provider>;
}

/** The signed-in user, or null on screens that are also open signed out (help, verify). */
export function useOptionalCurrentUser(): UserContextValue | null {
    return useContext(UserContext) ?? null;
}

export function useCurrentUser(): UserContextValue {
    const ctx = useContext(UserContext);
    if (!ctx) throw new Error('useCurrentUser must be used within a UserProvider');
    return ctx;
}
