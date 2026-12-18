import { assignedStreams } from './marks/teaching-scope';
import { embedOne, fetchAllRows } from './postgrest';
import { createSupabaseAdmin } from './supabase-admin';

export type TeacherPermissions = {
  isClassTeacher: boolean;
  isSubjectTeacher: boolean;
  classTeacherStreams: string[]; // grade_stream_id
  classTeacherGrades: string[]; // grade_id derived from streams
  subjectTeacherAssignments: {
    subject_id: string;
    grade_id: string;
    grade_stream_id: string | null;
  }[];
};

/** Year ids come from school-scoped terms or validated school years. */
export async function teachingDuties(userId: string, schoolId: string, years: string[]) {
  const db = createSupabaseAdmin();
  const { data: teacher, error } = await db.from('subject_teachers').select('id').eq('user_id', userId).maybeSingle();
  if (error) throw new Error('Could not check the teaching account.');
  if (!teacher) return [];
  const [{ rows, error: dutyError }, { rows: streams, error: streamError }] = await Promise.all([
    fetchAllRows(() => db.from('subject_teacher_assignments')
      .select('id, academic_year_id, grade_id, grade_stream_id, subject_id, subject_teacher_id, subjects(name), grades(name_display)')
      .in('academic_year_id', years).order('id')),
    fetchAllRows(() => db.from('grade_streams').select('id, grade_id, full_name').eq('school_id', schoolId).order('id')),
  ]);
  if (dutyError || streamError) throw new Error('Could not load teaching assignments.');
  const names = new Map(streams.map(s => [s.id, s.full_name]));
  return assignedStreams(rows, streams, teacher.id).map(row => ({
    academic_year_id: row.academic_year_id, grade_id: row.grade_id,
    subject_id: row.subject_id, grade_stream_id: row.grade_stream_id,
    subject: embedOne(row.subjects)?.name?.trim(), group: names.get(row.grade_stream_id) || embedOne(row.grades)?.name_display,
  }));
}

export async function getTeacherPermissions(userId: string, academicYearId?: string): Promise<TeacherPermissions> {
  const supabase = createSupabaseAdmin();
  
  const perms: TeacherPermissions = {
    isClassTeacher: false,
    isSubjectTeacher: false,
    classTeacherStreams: [],
    classTeacherGrades: [],
    subjectTeacherAssignments: [],
  };

  // An exam belongs to its own school year, even after next year is set up.
  const { data: userData } = await supabase
    .from('users')
    .select('school_id')
    .eq('id', userId)
    .single();

  if (!userData?.school_id) return perms;
  let year = supabase.from('academic_years').select('id').eq('school_id', userData.school_id);
  if (academicYearId) year = year.eq('id', academicYearId);
  const { data: currentYear, error: yearError } = await year.order('start_date', { ascending: false }).limit(1).maybeSingle();
  if (yearError) throw new Error('Could not load the school year.');
  if (!currentYear) return perms;
  const currentYearId = currentYear.id;

  // 1. Check class teacher - filter by current academic year
  const classQuery = supabase
    .from('class_teachers')
    .select('current_grade_stream_id, grade_streams(grade_id), academic_year_id')
    .eq('user_id', userId).eq('academic_year_id', currentYearId);

  const [{ data: classes, error }, duties] = await Promise.all([
    classQuery, teachingDuties(userId, userData.school_id, [currentYearId]),
  ]);
  if (error) throw new Error('Could not load assigned classes.');
  perms.isClassTeacher = !!classes?.length;
  perms.classTeacherStreams = (classes ?? []).map(r => r.current_grade_stream_id);
  perms.classTeacherGrades = [...new Set((classes ?? []).map(r => embedOne(r.grade_streams)?.grade_id).filter(Boolean))];
  perms.isSubjectTeacher = duties.length > 0;
  perms.subjectTeacherAssignments = duties.map(({ grade_id, subject_id, grade_stream_id }) => ({ grade_id, subject_id, grade_stream_id }));
  return perms;
}

// Utility to check if a student is visible to a teacher
export function isStudentVisibleToTeacher(student: any, perms: TeacherPermissions) {
  if (perms.isClassTeacher && perms.classTeacherStreams.includes(student.current_grade_stream_id)) {
    return true;
  }
  
  if (perms.isSubjectTeacher) {
    // Subject teacher can see student if they teach the student's exact stream
    // OR if they teach the student's grade (all streams)
    const matchesAssignment = perms.subjectTeacherAssignments.some(a => {
      if (a.grade_stream_id) {
        return a.grade_stream_id === student.current_grade_stream_id;
      } else {
        return a.grade_id === student.grade_streams?.grade_id || a.grade_id === student.grade_id;
      }
    });
    if (matchesAssignment) return true;
  }
  
  return false;
}

export { isExamVisibleToTeacher, canReleaseExam } from './marks/paper-access';

/** Resolve mixed-year lists once per school year, never against the newest year. */
export async function examPermissionsByYear(userId: string, exams: readonly { academic_year_id: string }[]) {
  const years = [...new Set(exams.map(e => e.academic_year_id).filter(Boolean))];
  return new Map(await Promise.all(years.map(async id => [id, await getTeacherPermissions(userId, id)] as const)));
}

export function isStreamVisibleToTeacher(stream: any, perms: TeacherPermissions) {
  if (perms.isClassTeacher && perms.classTeacherStreams.includes(stream.id)) {
    return true;
  }
  
  if (perms.isSubjectTeacher) {
    const matchesAssignment = perms.subjectTeacherAssignments.some(a => {
      if (a.grade_stream_id) {
        return a.grade_stream_id === stream.id;
      } else {
        return a.grade_id === stream.grade_id;
      }
    });
    if (matchesAssignment) return true;
  }
  
  return false;
}

export function isSubjectVisibleToTeacher(subject: any, perms: TeacherPermissions) {
  // Class teachers (who are NOT also subject teachers): see all subjects
  // since they need to view student performance across all subjects
  if (perms.isClassTeacher) {
    return true;
  }

  // Subject teachers: only see their assigned subjects
  if (perms.isSubjectTeacher) {
    if (perms.subjectTeacherAssignments.some(a => a.subject_id === subject.id)) {
      return true;
    }
  }

  return false;
}

/** Where a learner sits: their stream and that stream's grade. */
export type StudentPlacement = { current_grade_stream_id: string | null; grade_id: string | null };

/**
 * Whether a teacher records this subject's marks for this learner.
 *
 * In a streamed grade each stream usually has its own subject teacher, so a
 * teacher gets the learners of the streams they teach the subject in — every
 * stream when they were assigned the whole grade — plus their own class as
 * class teacher. A grade with one stream is the same rule with one stream.
 */
export function canTeacherMarkStudent(perms: TeacherPermissions, subjectId: string, student: StudentPlacement): boolean {
  const streamId = student.current_grade_stream_id;
  if (streamId && perms.classTeacherStreams.includes(streamId)) return true;
  return perms.subjectTeacherAssignments.some(a =>
    a.subject_id === subjectId &&
    (a.grade_stream_id ? a.grade_stream_id === streamId : a.grade_id === student.grade_id),
  );
}

/** The ids, of those given, whose `subjectId` marks this teacher may record. */
export async function markableStudentIds(perms: TeacherPermissions, subjectId: string, studentIds: string[], exam?: { grade_id: string; grade_stream_id: string | null }): Promise<Set<string>> {
  if (studentIds.length === 0) return new Set();
  const { data, error } = await createSupabaseAdmin()
    .from('students')
    .select('id, current_grade_stream_id, grade_streams ( grade_id )')
    .in('id', studentIds);
  if (error) throw new Error(`Failed to load learners' classes: ${error.message}`);
  return new Set(
    (data ?? [])
      .filter(s => {
        const stream = Array.isArray(s.grade_streams) ? s.grade_streams[0] : s.grade_streams;
        if (exam && (exam.grade_id !== stream?.grade_id || (exam.grade_stream_id && exam.grade_stream_id !== s.current_grade_stream_id))) return false;
        return canTeacherMarkStudent(perms, subjectId, {
          current_grade_stream_id: s.current_grade_stream_id as string | null,
          grade_id: (stream?.grade_id as string | undefined) ?? null,
        });
      })
      .map(s => s.id as string),
  );
}
