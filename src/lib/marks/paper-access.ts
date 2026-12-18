import type { TeacherPermissions } from '../teacher-utils';

interface Paper { subject_id: string; grade_id: string; grade_stream_id?: string | null }

/** A historical creator id conveys no authority after a handover. */
export function isExamVisibleToTeacher(paper: Paper, perms?: TeacherPermissions): boolean {
  if (!perms) return false;
  if (perms.isClassTeacher && (paper.grade_stream_id
    ? perms.classTeacherStreams.includes(paper.grade_stream_id)
    : perms.classTeacherGrades.includes(paper.grade_id))) return true;

  return perms.subjectTeacherAssignments.some(a =>
    a.subject_id === paper.subject_id && a.grade_id === paper.grade_id &&
    (!paper.grade_stream_id || !a.grade_stream_id || a.grade_stream_id === paper.grade_stream_id));
}

/** Release changes visibility for the entire paper, even for a streamed grade. */
export function canReleaseExam(paper: Paper, perms?: TeacherPermissions): boolean {
  if (!perms || !isExamVisibleToTeacher(paper, perms)) return false;
  if (paper.grade_stream_id || (perms.isClassTeacher && perms.classTeacherGrades.includes(paper.grade_id))) return true;
  return perms.subjectTeacherAssignments.some(a =>
    a.subject_id === paper.subject_id && a.grade_id === paper.grade_id && !a.grade_stream_id);
}
