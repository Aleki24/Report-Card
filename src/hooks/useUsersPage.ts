"use client";

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useAuth, type UserRole } from '@/components/AuthProvider';
import { jsonBody } from '@/lib/api-error-message';
import { CLASS_TEACHER_REPLACE } from '@/lib/class-teacher';
import { fullName, roleGroupOf, type ClassFilter, type GradeGroup, type RoleFilter, type StatusFilter, type UserSort } from '@/components/users/userMeta';
import { phoneVariants } from '@/lib/phone';
import { memberIdentity } from '@/lib/account-access';
import { toast } from 'sonner';
import { useConfirm } from '@/components/ui/ConfirmProvider';

export interface UserRow {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  username: string;
  phone: string | null;
  role: UserRole;
  is_active: boolean;
  created_at: string;
  admission_number?: string | null;
  job_title?: string | null;
  /** The learner's photo for students, the account photo for everyone else. */
  avatar_url?: string | null;
  /** Students only: the class (grade stream) they are currently in. */
  class_name?: string | null;
  /** Students only: that class's grade, and its place in the school's order. */
  grade_name?: string | null;
  grade_order?: number | null;
}

export type RoleCounts = Record<RoleFilter, number>;

export interface GradeStreamOption { id: string; full_name: string; grade_id?: string; grades?: { academic_level_id: string; name_display: string } }
export interface ClassTeacherAssignment { user_id: string; current_grade_stream_id: string; }
/** A class's class teacher this year, for labelling the class pickers. */
export interface ClassHolder { userId: string; name: string; }
export interface AcademicLevelOption { id: string; code: string; name: string; }
export interface SubjectOption { id: string; name: string; code: string; academic_level_id?: string | null; }
/**
 * `code` and `academic_level_id` come back from /api/admin/academic-structure
 * (it selects `*`) and are what place a class in its curriculum band, so the
 * subject picker can offer only what that class actually takes.
 */
export interface GradeOption { id: string; name_display: string; code?: string | null; academic_level_id?: string | null; }

// CLASS_TEACHER and SUBJECT_TEACHER are one "Teacher" form in the UI — the class
// assignment is just an optional field on it, not a distinct role to switch to.
export const isTeacherRole = (role: UserRole) => role === 'CLASS_TEACHER' || role === 'SUBJECT_TEACHER';

export function useUsersPage() {
  const confirm = useConfirm();
  const { profile } = useAuth();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Invite result state
  const [showInviteResult, setShowInviteResult] = useState(false);
  const [invitedUsername, setInvitedUsername] = useState('');
  const [invitedCode, setInvitedCode] = useState('');
  const [invitedName, setInvitedName] = useState('');
  const [invitedNotified, setInvitedNotified] = useState<{ sms: boolean; email: boolean } | null>(null);

  // Filter, search, pagination state
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [sortBy, setSortBy] = useState<UserSort>('newest');
  const [classFilter, setClassFilter] = useState<ClassFilter>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const usersPerPage = 12;

  // Profile dialog
  // Stored by id and read from the list, so a refresh after an edit shows the saved values.
  const [viewingUserId, setViewingUserId] = useState<string | null>(null);
  const viewingUser = useMemo(() => users.find(u => u.id === viewingUserId) ?? null, [users, viewingUserId]);
  const setViewingUser = useCallback((user: UserRow | null) => setViewingUserId(user?.id ?? null), []);

  // Password reset
  const [resettingPasswordId, setResettingPasswordId] = useState<string | null>(null);
  const [showResetResult, setShowResetResult] = useState(false);
  const [resetResultInviteCode, setResetResultInviteCode] = useState('');
  const [resetResultNotified, setResetResultNotified] = useState<{ sms: boolean; email: boolean } | null>(null);

  // Modals
  const [showModal, setShowModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRow | null>(null);

  // Shared form state
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Dropdown data
  const [gradeStreams, setGradeStreams] = useState<GradeStreamOption[]>([]);
  const [academicLevels, setAcademicLevels] = useState<AcademicLevelOption[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [grades, setGrades] = useState<GradeOption[]>([]);
  const [classTeacherAssignments, setClassTeacherAssignments] = useState<ClassTeacherAssignment[]>([]);

  // Edit user form state
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('CLASS_TEACHER');
  const [editJobTitle, setEditJobTitle] = useState('');
  const [editClassTeacherStreamId, setEditClassTeacherStreamId] = useState('');
  const [editSubjectTeacherSubjects, setEditSubjectTeacherSubjects] = useState<{subject_id: string, grade_id: string}[]>([]);
  const [editAssignmentsLoaded, setEditAssignmentsLoaded] = useState(true);

  // Invite form state
  const [formFirstName, setFormFirstName] = useState('');
  const [formLastName, setFormLastName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formRole, setFormRole] = useState<UserRole>('CLASS_TEACHER');
  const [formJobTitle, setFormJobTitle] = useState('');
  const [usersError, setUsersError] = useState<string | null>(null);
  const [formAdmissionNumber, setFormAdmissionNumber] = useState('');
  const [formGradeStreamId, setFormGradeStreamId] = useState('');
  const [formAcademicLevelId, setFormAcademicLevelId] = useState('');
  const [formClassTeacherStreamId, setFormClassTeacherStreamId] = useState('');
  const [formSubjectTeacherSubjects, setFormSubjectTeacherSubjects] = useState<{subject_id: string, grade_id: string}[]>([{ subject_id: '', grade_id: '' }]);

  /** `silent` refreshes in place without swapping the directory for its skeleton. */
  const fetchData = useCallback(async ({ silent = false }: { silent?: boolean } = {}) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch('/api/school/data?type=users', { cache: 'no-store' });
      const json = await res.json();
      // A failed load keeps the list already shown; it is not "no users yet".
      if (!res.ok) throw new Error(json?.error || 'Could not load users.');
      setUsers(json.data || []);
      setUsersError(null);
    } catch (err) {
      console.error('Failed to fetch users data:', err);
      setUsersError(err instanceof Error ? err.message : 'Could not load users.');
    }
    setLoading(false);
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);
  const refreshUsers = useCallback(() => fetchData({ silent: true }), [fetchData]);

  const fetchDropdowns = useCallback(async () => {
    try {
      const [gsRes, structureRes, ctaRes] = await Promise.all([
        fetch('/api/school/data?type=grade_streams', { cache: 'no-store' }),
        fetch('/api/admin/academic-structure', { cache: 'no-store' }),
        fetch('/api/school/data?type=class_teacher_assignments', { cache: 'no-store' }),
      ]);
      const [gsJson, structureJson, ctaJson] = await Promise.all([gsRes.json(), structureRes.json(), ctaRes.json()]);

      if (!gsRes.ok) throw new Error(gsJson.error || 'Failed to fetch grade streams');
      if (!structureRes.ok) throw new Error(structureJson.error || 'Failed to fetch academic structure');

      setGradeStreams(gsJson.data || []);
      setAcademicLevels(structureJson.academic_levels || []);
      setSubjects(structureJson.subjects || []);
      setGrades(structureJson.grades || []);
      setClassTeacherAssignments(ctaRes.ok ? (ctaJson.data || []) : []);
    } catch (err) {
      console.error('Failed to load dropdown data', err);
      setFormError(err instanceof Error ? err.message : 'Failed to load dropdown data');
    }
  }, []);

  useEffect(() => { if (showModal) fetchDropdowns(); }, [showModal, fetchDropdowns]);

  const resetForm = () => {
    setFormFirstName(''); setFormLastName(''); setFormPhone('');
    setFormRole('CLASS_TEACHER'); setFormJobTitle('');
    setFormAdmissionNumber(''); setFormGradeStreamId(''); setFormAcademicLevelId('');
    setFormClassTeacherStreamId('');
    setFormSubjectTeacherSubjects([{ subject_id: '', grade_id: '' }]);
    setFormError('');
  };

  const handleInviteUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(''); setSubmitting(true);
    const payload: Record<string, unknown> = {
      first_name: formFirstName.trim(), last_name: formLastName.trim(), phone: formPhone.trim(),
      role: formRole, school_id: profile?.school_id ?? undefined,
    };
    if (formRole === 'STUDENT') { payload.admission_number = formAdmissionNumber; payload.grade_stream_id = formGradeStreamId; payload.academic_level_id = formAcademicLevelId; }
    else if (formRole === 'STAFF') { payload.job_title = formJobTitle; }
    else if (isTeacherRole(formRole)) {
      // Class-teacher duty is just an optional field on the one teacher form now,
      // not a separate role choice — whether a class was picked decides the role sent.
      payload.role = formClassTeacherStreamId ? 'CLASS_TEACHER' : 'SUBJECT_TEACHER';
      payload.class_teacher_grade_stream_id = formClassTeacherStreamId || undefined;
      payload.subject_teacher_subjects = formSubjectTeacherSubjects.filter(s => s.subject_id && s.grade_id);
    }
    try {
      const res = await fetch('/api/admin/create-user', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok) { setFormError(data.error || 'Failed to add user'); }
      else {
        setInvitedUsername(data.credentials?.username ?? ''); setInvitedCode(data.credentials?.invite_code ?? '');
        setInvitedName(`${data.user?.first_name || ''} ${data.user?.last_name || ''}`);
        setInvitedNotified(data.notified ?? null);
        setShowModal(false); setShowInviteResult(true); fetchData(); resetForm();
      }
    } catch { setFormError('Network error. Please try again.'); }
    finally { setSubmitting(false); }
  };

  const resetUserPassword = async (user: UserRow) => {
    if (!user.is_active && user.id.startsWith('user_')) {
      toast.error('Restore access from this profile before issuing a code.');
      return;
    }
    if (!(await confirm({ title: `Issue a new code for ${user.first_name} ${user.last_name}?`, message: `Check ${memberIdentity(user)}. The new code replaces all previous codes.`, confirmText: 'Issue new code', variant: 'warning' }))) return;
    setResettingPasswordId(user.id);
    try {
      const res = await fetch('/api/admin/reset-user-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: user.id }) });
      const data = await res.json();
      if (!res.ok) { toast.error(data.error || 'Failed to reset password'); }
      else { setResetResultInviteCode(data.password); setResetResultNotified(data.notified ?? null); setShowResetResult(true); fetchData(); }
    } catch { toast.error('Network error'); }
    finally { setResettingPasswordId(null); }
  };

  const handleEditClick = async (user: UserRow) => {
    const isTeacher = isTeacherRole(user.role);
    setEditingUser(user); setEditFirstName(user.first_name); setEditLastName(user.last_name);
    setEditPhone(user.phone || ''); setEditRole(user.role); setEditJobTitle(user.job_title || '');
    setEditClassTeacherStreamId(''); setEditSubjectTeacherSubjects([]);
    // A teacher's class and subjects are only sent back once they have loaded:
    // saving the empty form before (or after a failed load) removed them.
    setEditAssignmentsLoaded(!isTeacher);
    setFormError('');
    try { await fetchDropdowns(); } catch (err) { console.error('Failed to load dropdowns', err); }
    setShowEditModal(true);
    if (isTeacher) {
      try {
        const res = await fetch(`/api/admin/user-assignments?user_id=${user.id}`, { cache: 'no-store' });
        const data = (await res.json()) as { class_teacher?: { grade_stream_id: string } | null; subject_assignments?: { subject_id: string; grade_id: string }[] };
        if (!res.ok) throw new Error('assignments');
        if (data.class_teacher) setEditClassTeacherStreamId(data.class_teacher.grade_stream_id);
        const subjects = data.subject_assignments ?? [];
        setEditSubjectTeacherSubjects(subjects.length > 0 ? subjects.map(a => ({ subject_id: a.subject_id, grade_id: a.grade_id })) : [{ subject_id: '', grade_id: '' }]);
        setEditAssignmentsLoaded(true);
      } catch (err) {
        console.error('Failed to fetch assignments', err);
        setFormError('Could not load this teacher’s class and subjects. Other changes can be saved; their class and subjects will be left as they are.');
      }
    }
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setFormError(''); setSubmitting(true);
    const payload: Record<string, unknown> = { user_id: editingUser.id, first_name: editFirstName.trim(), last_name: editLastName.trim(), phone: editPhone.trim() };
    if (editRole !== 'PARENT' && editRole !== 'PENDING') payload.role = editRole;
    if (editRole === 'STAFF') { payload.job_title = editJobTitle; }
    if (isTeacherRole(editRole) && !editAssignmentsLoaded) {
      // Their assignments never loaded: leave role, class and subjects untouched.
      payload.role = editingUser.role;
    } else if (isTeacherRole(editRole)) {
      // Same as invite: the class field is optional, so clearing/setting it is what
      // decides CLASS_TEACHER vs SUBJECT_TEACHER — no separate role switch to make.
      payload.role = editClassTeacherStreamId ? 'CLASS_TEACHER' : 'SUBJECT_TEACHER';
      payload.class_teacher_grade_stream_id = editClassTeacherStreamId || null;
      payload.subject_teacher_subjects = editSubjectTeacherSubjects.filter(s => s.subject_id && s.grade_id);
    }
    const save = async (body: Record<string, unknown>) => {
      const res = await fetch('/api/admin/update-user', jsonBody('PUT', body));
      const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
      return { res, data };
    };
    try {
      let { res, data } = await save(payload);
      // Giving the teacher a class someone else holds (or moving them from
      // their own) asks first, in the server's words, then goes ahead.
      if (res.status === 409 && data.code === CLASS_TEACHER_REPLACE) {
        if (!(await confirm({ title: 'Replace the class teacher?', message: data.error, confirmText: 'Replace', variant: 'warning' }))) return;
        ({ res, data } = await save({ ...payload, replace_class_teacher: true }));
      }
      if (!res.ok) { setFormError(data.error || 'Failed to update user'); }
      else { setShowEditModal(false); fetchData(); fetchDropdowns(); }
    } catch { setFormError('Network error. Please try again.'); }
    finally { setSubmitting(false); }
  };

  const classHolders = useMemo<ReadonlyMap<string, ClassHolder>>(() => {
    const names = new Map(users.map(u => [u.id, fullName(u)]));
    return new Map(classTeacherAssignments.map(a => [a.current_grade_stream_id, { userId: a.user_id, name: names.get(a.user_id) ?? 'Another teacher' }]));
  }, [users, classTeacherAssignments]);

  useEffect(() => { setCurrentPage(1); }, [users.length, roleFilter, statusFilter, sortBy, searchQuery, classFilter]);

  const gradeGroups = useMemo<GradeGroup[]>(() => {
    const byGrade = new Map<string, { order: number; classes: Set<string> }>();
    for (const u of users) {
      if (!u.grade_name || !u.class_name) continue;
      const entry = byGrade.get(u.grade_name) ?? { order: u.grade_order ?? Number.MAX_SAFE_INTEGER, classes: new Set<string>() };
      entry.classes.add(u.class_name);
      byGrade.set(u.grade_name, entry);
    }
    return [...byGrade.entries()]
      .sort(([a, x], [b, y]) => x.order - y.order || a.localeCompare(b, undefined, { numeric: true }))
      .map(([grade, { classes }]) => ({ grade, classes: [...classes].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) }));
  }, [users]);

  const { roleCounts, inactiveCount } = useMemo(() => {
    const counts: RoleCounts = { ALL: users.length, ADMIN: 0, TEACHER: 0, STAFF: 0, STUDENT: 0, PARENT: 0 };
    let inactive = 0;
    for (const u of users) {
      const group = roleGroupOf(u.role);
      if (group) counts[group] += 1;
      if (!u.is_active) inactive += 1;
    }
    return { roleCounts: counts, inactiveCount: inactive };
  }, [users]);

  const { paginatedUsers, totalPages, filteredUsers } = useMemo(() => {
    let filtered = users;
    if (roleFilter !== 'ALL') filtered = filtered.filter(u => roleGroupOf(u.role) === roleFilter);
    if (statusFilter !== 'ALL') filtered = filtered.filter(u => u.is_active === (statusFilter === 'ACTIVE'));
    if (classFilter) {
      const [kind, name] = [classFilter.slice(0, classFilter.indexOf(':')), classFilter.slice(classFilter.indexOf(':') + 1)];
      filtered = filtered.filter(u => (kind === 'grade' ? u.grade_name : u.class_name) === name);
    }
    if (searchQuery.trim()) {
      const query = searchQuery.trim().toLowerCase();
      const phones = phoneVariants(query);
      filtered = filtered.filter(u =>
        `${u.first_name} ${u.last_name}`.toLowerCase().includes(query) ||
        (u.email && u.email.toLowerCase().includes(query)) ||
        (u.username && u.username.toLowerCase().includes(query)) ||
        (u.phone && (u.phone.includes(query) || phones.includes(u.phone))) ||
        u.admission_number?.toLowerCase().includes(query) ||
        u.class_name?.toLowerCase().includes(query)
      );
    }
    // The API already returns newest first; only re-sort for name order.
    if (sortBy === 'name') filtered = [...filtered].sort((a, b) => fullName(a).localeCompare(fullName(b)));
    const total = Math.ceil(filtered.length / usersPerPage);
    const paginated = filtered.slice((currentPage - 1) * usersPerPage, currentPage * usersPerPage);
    return { paginatedUsers: paginated, totalPages: total, filteredUsers: filtered };
  }, [users, currentPage, usersPerPage, roleFilter, statusFilter, sortBy, searchQuery, classFilter]);

  return {
    // Data
    users, loading, usersError, paginatedUsers, totalPages, filteredUsers, roleCounts, inactiveCount,
    // Filter / search / sort / pagination
    roleFilter, setRoleFilter, statusFilter, setStatusFilter, sortBy, setSortBy, classFilter, setClassFilter, gradeGroups,
    searchQuery, setSearchQuery, currentPage, setCurrentPage, usersPerPage,
    // Profile dialog
    viewingUser, setViewingUser, refreshUsers,
    // Invite modal
    showModal, setShowModal, resetForm, handleInviteUser,
    formFirstName, setFormFirstName, formLastName, setFormLastName, formPhone, setFormPhone,
    formRole, setFormRole, formJobTitle, setFormJobTitle,
    formAdmissionNumber, setFormAdmissionNumber, formGradeStreamId, setFormGradeStreamId,
    formAcademicLevelId, setFormAcademicLevelId, formClassTeacherStreamId, setFormClassTeacherStreamId,
    formSubjectTeacherSubjects, setFormSubjectTeacherSubjects,
    // Edit modal
    showEditModal, setShowEditModal, editingUser, handleEditClick, handleUpdateUser,
    editFirstName, setEditFirstName, editLastName, setEditLastName, editPhone, setEditPhone,
    editRole, setEditRole, editJobTitle, setEditJobTitle,
    editClassTeacherStreamId, setEditClassTeacherStreamId, editSubjectTeacherSubjects, setEditSubjectTeacherSubjects,
    // Invite result
    showInviteResult, setShowInviteResult, invitedUsername, invitedCode, invitedName, invitedNotified,
    // Password reset
    resetUserPassword, resettingPasswordId, showResetResult, setShowResetResult, resetResultInviteCode, resetResultNotified,
    // Shared
    formError, submitting, gradeStreams, academicLevels, subjects, grades, classTeacherAssignments, classHolders,
  };
}
