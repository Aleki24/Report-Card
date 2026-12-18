import { useDownload } from '@/lib/useDownload';
import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react-native';
import { Text, View } from 'react-native';
import { useApi } from '@/lib/api';
import { useApiQuery } from '@/lib/useApiQuery';
import { inviteDeliveryMessage, type InviteDelivery } from '@shared/invite-delivery';
import { CLASS_TEACHER_URL, holdersByClass, type ClassTeacherCandidates } from '@shared/class-teacher';
import { sendConfirmingReplace } from '@/lib/classTeacher';
import { useGradeStreams } from '@/lib/useSchoolData';
import { ROLE_LABELS, isRoleIn, roleLabel, type UserRole } from '@/lib/roles';
import { SIGNING_ROLES } from '@shared/signatures';
import { ASSIGNABLE_ROLES } from '@shared/roles';
import { SignatureCard } from '@/components/account/SignatureCard';
import { errorMessage, formatDate, fullName, pluralize } from '@/lib/format';
import { spacing, fonts, useTheme } from '@/lib/theme';
import {
    Badge, Button, ButtonRow, Card, ChipSelect, EmptyState, ErrorBanner, ListCard, ListRow, LoadingView, Notice,
    Screen, ScreenHeader, SearchField, StatGrid, StatTile, TextField,
} from '@/components/ui';
import { RequireScreen } from '@/components/RequireScreen';
import { phoneVariants } from '@shared/phone';
import { accessAction, memberIdentity } from '@shared/account-access';
import { useCurrentUser } from '@/lib/UserContext';
import { askConfirm, confirmAlert } from '@/lib/confirm';

interface SchoolUser {
    id: string;
    first_name: string;
    last_name: string;
    email: string | null;
    username: string | null;
    phone: string | null;
    role: UserRole;
    is_active: boolean;
    created_at: string;
    job_title: string | null;
    admission_number: string | null;
}

interface UserAssignments {
    class_teacher: { grade_stream_id: string } | null;
    subject_assignments: { subject_id: string; grade_id: string }[];
}

/** The web's invite form offers one "Teacher" choice; picking a class makes them a class teacher. */
type InviteRole = 'TEACHER' | 'ADMIN' | 'STAFF';
const INVITE_ROLES: { value: InviteRole; label: string }[] = [
    { value: 'TEACHER', label: 'Teacher' },
    { value: 'ADMIN', label: 'Admin' },
    { value: 'STAFF', label: 'Non-teaching staff' },
];

const NO_CLASS = '__none__';

type Filter = 'ALL' | UserRole;

export default function UsersScreen() {
    return (
        <RequireScreen screen="users">
            <UsersContent />
        </RequireScreen>
    );
}

function UsersContent() {
    const download = useDownload();
    const { colors } = useTheme();
    const api = useApi();
    const { data, loading, error, refresh, refreshing } = useApiQuery<SchoolUser[]>('/api/school/data?type=users', { private: true });
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState<Filter>('ALL');
    const [inviting, setInviting] = useState(false);
    const [editing, setEditing] = useState<string | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [message, setMessage] = useState<{ tone: 'success' | 'danger' | 'warning'; text: string } | null>(null);

    const users = data ?? [];
    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        const phones = phoneVariants(q);
        return users.filter((u) => (filter === 'ALL' || u.role === filter) && (!q || (!!u.phone && phones.includes(u.phone)) || `${fullName(u)} ${u.username ?? ''} ${u.phone ?? ''} ${u.email ?? ''}`.toLowerCase().includes(q)));
    }, [users, search, filter]);

    const resetCode = (u: SchoolUser) =>
        confirmAlert('Issue a new invite code?', `${accessAction(u).person} will use it to sign in. Previous codes will stop working.`, [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Issue code',
                onPress: async () => {
                    setBusy(u.id);
                    try {
                        const res = await api.post<{ password: string; notified?: InviteDelivery }>('/api/admin/reset-user-password', { user_id: u.id });
                        const delivery = inviteDeliveryMessage(res.notified);
                        setMessage({ tone: delivery && !delivery.sent ? 'warning' : 'success', text: `New invite code for ${fullName(u)}: ${res.password}. ${delivery?.text ?? ''}`.trim() });
                        refresh();
                    } catch (err) {
                        setMessage({ tone: 'danger', text: errorMessage(err, 'Failed to reset') });
                    } finally {
                        setBusy(null);
                    }
                },
            },
        ]);

    const printCodes = async () => {
        setBusy('print');
        try {
            await download('/api/admin/invite-codes/pdf?category=all&status=active&format=pdf', 'Invite_codes.pdf');
        } catch (err) {
            setMessage({ tone: 'danger', text: errorMessage(err, 'Download failed') });
        } finally {
            setBusy(null);
        }
    };

    if (loading) return <LoadingView />;

    return (
        <Screen onRefresh={refresh} refreshing={refreshing}>
            <ScreenHeader title="Users" action={!inviting ? <Button size="sm" icon={Plus} label="Invite" onPress={() => setInviting(true)} /> : undefined} />
            {error ? <ErrorBanner message={error} onRetry={refresh} /> : null}
            {message ? <Notice tone={message.tone} message={message.text} onDismiss={() => setMessage(null)} /> : null}

            <StatGrid>
                <StatTile label="Accounts" value={users.length} />
                <StatTile label="Staff" value={users.filter(u => ['CLASS_TEACHER', 'SUBJECT_TEACHER', 'STAFF', 'ADMIN'].includes(u.role)).length} />
                <StatTile label="Students" value={users.filter((u) => u.role === 'STUDENT').length} />
                <StatTile label="Inactive" value={users.filter((u) => !u.is_active).length} />
            </StatGrid>

            {inviting ? (
                <InviteForm

                    onCancel={() => setInviting(false)}
                    onDone={(text) => {
                        setInviting(false);
                        setMessage({ tone: 'success', text });
                        refresh();
                    }}
                />
            ) : (
                <ButtonRow>
                    <Button variant="secondary" label="Print invite codes" onPress={printCodes} loading={busy === 'print'} />
                </ButtonRow>
            )}

            <View style={{ marginTop: spacing.md }}>
                <SearchField value={search} onChangeText={setSearch} placeholder="Search name, email, username or phone" />
                <ChipSelect
                    options={[{ value: 'ALL' as Filter, label: 'All' }, ...(['ADMIN', 'CLASS_TEACHER', 'SUBJECT_TEACHER', 'STAFF', 'STUDENT', 'PARENT', 'PENDING'] as const).map((r) => ({ value: r as Filter, label: ROLE_LABELS[r] }))]}
                    value={filter}
                    onChange={setFilter}
                />
            </View>

            {filtered.length === 0 ? (
                <EmptyState title="No users found" />
            ) : (
                <>
                    <Text style={{ fontSize: 12, color: colors.muted, marginBottom: spacing.sm }}>{pluralize(filtered.length, 'account')}</Text>
                    <ListCard>
                        {filtered.map((u) => (
                            <View key={u.id}>
                                <ListRow
                                    title={fullName(u)}
                                    subtitle={[u.job_title ?? roleLabel(u.role), memberIdentity(u)].filter(Boolean).join(' · ')}
                                    meta={`Joined ${formatDate(u.created_at)}${u.admission_number ? ` · ${u.admission_number}` : ''}`}
                                    right={u.is_active ? <Badge label={roleLabel(u.role)} variant={u.role === 'ADMIN' ? 'danger' : u.role === 'STUDENT' ? 'success' : 'info'} /> : <Badge label={accessAction(u).status} />}
                                    onPress={() => setEditing(editing === u.id ? null : u.id)}
                                />
                                {editing === u.id ? (
                                    <EditUser
                                        user={u}
                                        onReset={() => resetCode(u)}
                                        resetting={busy === u.id}
                                        onCancel={() => setEditing(null)}
                                        onSaved={(notice) => {
                                            setEditing(null);
                                            setMessage({ tone: 'success', text: notice || `${fullName(u)} updated.` });
                                            refresh();
                                        }}
                                    />
                                ) : null}
                            </View>
                        ))}
                    </ListCard>
                </>
            )}
        </Screen>
    );
}

function InviteForm({ onCancel, onDone }: { onCancel: () => void; onDone: (message: string) => void }) {
    const { colors } = useTheme();
    const api = useApi();
    const { streams } = useGradeStreams();
    const [first, setFirst] = useState('');
    const [last, setLast] = useState('');
    const [phone, setPhone] = useState('');
    const [role, setRole] = useState<InviteRole>('TEACHER');
    const [jobTitle, setJobTitle] = useState('');
    const [classId, setClassId] = useState<string>(NO_CLASS);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const submit = async () => {
        if (!first.trim() || !last.trim() || !phone.trim()) return setError('Name and phone are required.');
        const payload: Record<string, unknown> = { first_name: first.trim(), last_name: last.trim(), phone: phone.trim() };
        if (role === 'TEACHER') {
            payload.role = classId === NO_CLASS ? 'SUBJECT_TEACHER' : 'CLASS_TEACHER';
            if (classId !== NO_CLASS) payload.class_teacher_grade_stream_id = classId;
            payload.subject_teacher_subjects = [];
        } else {
            payload.role = role;
            if (role === 'STAFF') payload.job_title = jobTitle.trim() || undefined;
        }
        setSaving(true);
        setError(null);
        try {
            const res = await api.post<{ credentials: { username: string; invite_code: string }; notified?: InviteDelivery }>('/api/admin/create-user', payload);
            onDone(`Invited ${first.trim()} ${last.trim()}. Username ${res.credentials.username} · invite code ${res.credentials.invite_code}. ${inviteDeliveryMessage(res.notified)?.text ?? ''} Assign subjects under Subjects → Teachers.`);
        } catch (err) {
            setError(errorMessage(err, 'Failed to invite'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Card style={{ marginBottom: spacing.md }}>
            <Text style={{ fontSize: 15, fontFamily: fonts.display, color: colors.foreground, marginBottom: spacing.md }}>Invite a user</Text>
            {error ? <ErrorBanner message={error} /> : null}
            <ChipSelect label="Role" options={INVITE_ROLES} value={role} onChange={setRole} />
            <TextField label="First name" value={first} onChangeText={setFirst} autoCapitalize="words" />
            <TextField label="Last name" value={last} onChangeText={setLast} autoCapitalize="words" />
            <TextField label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="0712345678" />
            {role === 'STAFF' ? <TextField label="Job title" value={jobTitle} onChangeText={setJobTitle} placeholder="e.g. Bursar" /> : null}
            {role === 'TEACHER' ? (
                <ChipSelect
                    label="Class teacher of (optional)"
                    options={[{ value: NO_CLASS, label: 'No class' }, ...streams.map((s) => ({ value: s.id, label: s.full_name }))]}
                    value={classId}
                    onChange={setClassId}
                />
            ) : null}
            <Text style={{ color: colors.muted, marginBottom: spacing.sm }}>Names can repeat. A unique username comes with the invite code.</Text>
            <ButtonRow>
                <Button variant="secondary" label="Cancel" onPress={onCancel} />
                <Button label="Invite" onPress={submit} loading={saving} />
            </ButtonRow>
        </Card>
    );
}

function EditUser({ user, onSaved, onCancel, onReset, resetting }: { user: SchoolUser; onSaved: (notice?: string) => void; onCancel: () => void; onReset: () => void; resetting: boolean }) {
    const { colors } = useTheme();
    const api = useApi();
    const { streams } = useGradeStreams();
    const isTeacher = user.role === 'CLASS_TEACHER' || user.role === 'SUBJECT_TEACHER';
    // Current assignments are sent back unchanged, so saving here never wipes subjects set elsewhere.
    const assignments = useApiQuery<UserAssignments>(isTeacher ? `/api/admin/user-assignments?user_id=${user.id}` : null, { raw: true });
    const [first, setFirst] = useState(user.first_name);
    const [last, setLast] = useState(user.last_name);
    const [phone, setPhone] = useState(user.phone ?? '');
    const [role, setRole] = useState<UserRole>(user.role);
    const [jobTitle, setJobTitle] = useState(user.job_title ?? '');
    const { profile } = useCurrentUser();
    const access = accessAction(user);
    const [classId, setClassId] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const effectiveClass = classId ?? assignments.data?.class_teacher?.grade_stream_id ?? NO_CLASS;
    const teacherRole = role === 'CLASS_TEACHER' || role === 'SUBJECT_TEACHER';
    // Who holds each class, so a taken class says so before it is picked.
    const candidates = useApiQuery<ClassTeacherCandidates>(teacherRole ? CLASS_TEACHER_URL : null);
    const holders = useMemo(() => {
        const byClass = holdersByClass(candidates.data?.teachers ?? []);
        for (const [classKey, holder] of byClass) if (holder.id === user.id) byClass.delete(classKey);
        return byClass;
    }, [candidates.data, user.id]);
    const replacing = effectiveClass === NO_CLASS ? null : holders.get(effectiveClass) ?? null;

    const changeAccess = async () => {
        if (saving || !await askConfirm(access.label + '?', access.person + '\n\n' + access.info + ' Unsaved profile edits will be discarded.', access.label)) return;
        setSaving(true);
        setError(null);
        try {
            await api.put('/api/admin/update-user', access.payload);
            onSaved(access.action === 'cancel' ? 'Unused invite codes cancelled.' : access.action === 'stop'
                ? 'School access stopped. Review classes and duties for handover.' : 'School access restored.');
        } catch (err) {
            setError(errorMessage(err, 'Refresh Users to check access.'));
        } finally {
            setSaving(false);
        }
    };
    const roleEditable = isRoleIn(user.role, ASSIGNABLE_ROLES);
    const save = async () => {
        const payload: Record<string, unknown> = { user_id: user.id, first_name: first.trim(), last_name: last.trim(), phone: phone.trim() };
        if (roleEditable) payload.role = role;
        if (role === 'STAFF') payload.job_title = jobTitle.trim();
        if (teacherRole) {
            // A teacher's class and subjects are only sent once they loaded (or
            // a class was picked here): an empty form removed them.
            const classKnown = !isTeacher || !!assignments.data || classId !== null;
            if (classKnown) {
                payload.role = effectiveClass === NO_CLASS ? 'SUBJECT_TEACHER' : 'CLASS_TEACHER';
                payload.class_teacher_grade_stream_id = effectiveClass === NO_CLASS ? null : effectiveClass;
            } else {
                payload.role = user.role;
            }
            if (assignments.data) {
                payload.subject_teacher_subjects = assignments.data.subject_assignments.map(({ subject_id, grade_id }) => ({ subject_id, grade_id }));
            }
        }
        setSaving(true);
        setError(null);
        try {
            const saved = await sendConfirmingReplace((replace) => api.put('/api/admin/update-user', { ...payload, replace_class_teacher: replace }));
            if (saved) onSaved();
        } catch (err) {
            setError(errorMessage(err, 'Failed to update'));
        } finally {
            setSaving(false);
        }
    };

    if (isTeacher && assignments.loading) return <LoadingView />;

    return (
        <View style={{ padding: spacing.md, backgroundColor: colors.mutedBg }}>
            {error ? <ErrorBanner message={error} /> : null}
            {isTeacher && assignments.error ? (
                <ErrorBanner message="Couldn’t load this teacher’s class and subjects. Other changes save; their class and subjects stay as they are." onRetry={assignments.reload} />
            ) : null}
            <TextField label="First name" value={first} onChangeText={setFirst} />
            <TextField label="Last name" value={last} onChangeText={setLast} />
            <TextField label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
            {roleEditable && user.role !== 'STUDENT' ? (
                <ChipSelect
                    label="Role"
                    wrap
                    options={(['ADMIN', 'SUBJECT_TEACHER', 'CLASS_TEACHER', 'STAFF'] as const).map((r) => ({ value: r as UserRole, label: ROLE_LABELS[r] }))}
                    value={teacherRole ? (effectiveClass === NO_CLASS ? 'SUBJECT_TEACHER' : 'CLASS_TEACHER') : role}
                    onChange={(r) => {
                        setRole(r);
                        if (r === 'SUBJECT_TEACHER') setClassId(NO_CLASS);
                    }}
                />
            ) : null}
            {teacherRole ? (
                <>
                    <ChipSelect
                        label="Class teacher of"
                        options={[
                            { value: NO_CLASS, label: 'No class' },
                            ...streams.map((s) => {
                                const holder = holders.get(s.id);
                                return { value: s.id, label: s.full_name, hint: holder ? `Class teacher: ${holder.name}` : undefined };
                            }),
                        ]}
                        value={effectiveClass}
                        onChange={setClassId}
                    />
                    {replacing ? (
                        <Text style={{ fontSize: 12, color: colors.muted, marginTop: -spacing.xs, marginBottom: spacing.sm }}>
                            {replacing.name} is this class’s class teacher. Saving makes them a subject teacher.
                        </Text>
                    ) : null}
                </>
            ) : null}
            {role === 'STAFF' ? <TextField label="Job title" value={jobTitle} onChangeText={setJobTitle} /> : null}
            {profile?.id !== user.id && profile?.role === 'ADMIN' && (
                <Card>
                    <Text style={{ fontFamily: fonts.semibold, color: colors.foreground }}>School access · {access.status}</Text>
                    <Text style={{ color: colors.muted, marginVertical: spacing.sm }}>{memberIdentity(user)}</Text>
                    <Button size="sm" variant="secondary" label={access.label} onPress={changeAccess} disabled={saving || resetting} />
                </Card>
            )}
            {isRoleIn(user.role, SIGNING_ROLES) ? (
                <SignatureCard
                    target={user.id}
                    title="Signature"
                    description={`Printed on the report cards and mark sheets ${user.first_name} signs as class teacher. Collect it here if they cannot add it from their own Profile.`}
                />
            ) : null}
            <ButtonRow>
                {access.action !== 'restore' && <Button size="sm" variant="ghost" label={user.is_active ? 'Reset password' : 'New invite code'} onPress={onReset} loading={resetting} disabled={saving} />}
                <Button size="sm" variant="secondary" label="Cancel" onPress={onCancel} />
                <Button size="sm" label="Save" onPress={save} loading={saving} />
            </ButtonRow>
        </View>
    );
}
