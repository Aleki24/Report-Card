export interface Duty {
  academic_year_id: string;
  subject_id: string;
  grade_id: string;
  grade_stream_id: string | null;
  subject_teacher_id: string;
}

interface Stream { grade_id: string; id: string }

/**
 * A named stream teacher overrides a grade default. Collapse to whole-grade
 * authority only when this teacher actually covers every stream of the grade.
 */
export function assignedStreams<T extends Duty>(rows: T[], streams: Stream[], teacherId: string): T[] {
  const result: T[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (row.subject_teacher_id !== teacherId) continue;
    const key = [row.academic_year_id, row.grade_id, row.subject_id].join(':');
    if (seen.has(key)) continue;
    seen.add(key);
    const duties = rows.filter(d => d.academic_year_id === row.academic_year_id && d.grade_id === row.grade_id && d.subject_id === row.subject_id);
    const grade = streams.filter(s => s.grade_id === row.grade_id);
    const defaults = duties.filter(d => !d.grade_stream_id);
    const owns = (matches: Duty[]) => matches.length > 0 && matches.every(d => d.subject_teacher_id === teacherId);
    const assigned = grade.filter(s => {
      const specific = duties.filter(d => d.grade_stream_id === s.id);
      return owns(specific.length ? specific : defaults);
    });
    if (grade.length ? assigned.length === grade.length : owns(defaults)) {
      result.push({ ...row, grade_stream_id: null });
    } else {
      for (const stream of assigned) result.push({ ...row, grade_stream_id: stream.id });
    }
  }
  return result;
}
