/** Portable across the web and the native app. Inputs are already authorised by the API. */
export interface TeachingTerm {
  id: string;
  name: string;
  academic_year_id: string;
  academic_year_name?: string | null;
  teaching?: string[];
}
export function termLabel(term: TeachingTerm) {
  const year = term.academic_year_name?.trim();
  return year && !term.name.includes(year) ? term.name + ' · ' + year : term.name;
}

export interface TeachingPaper {
  id: string; term_id: string; grade_id: string; grade_name: string;
  grade_stream_name?: string | null; subject_name: string; subject_id: string;
  exam_type: string; status?: string; can_release?: boolean;
}

export function teacherPapers<T extends TeachingPaper>(papers: readonly T[], termId: string, windows: ReadonlyMap<string,string>, release = false) {
  const visible = papers.filter(p => p.term_id === termId && (!release || p.can_release === true));
  const open = (p: T) => windows.get(p.grade_id) === p.exam_type;
  const group = (p: T) => p.grade_stream_name || p.grade_name;
  return visible.sort((a, b) => Number(open(b)) - Number(open(a)) ||
    group(a).localeCompare(group(b), undefined, { numeric: true }) || a.subject_name.localeCompare(b.subject_name));
}

export function teachingHint(term: TeachingTerm | undefined, terms: TeachingTerm[], shared = false) {
  const other = [...terms].reverse().find(t => t.academic_year_id !== term?.academic_year_id && t.teaching?.length);
  if (shared) return { title: 'Shared papers', text: 'You can mark your stream and review its results. Ask the teacher responsible for the whole paper or your administrator to release it.' };
  if (!term) return { title: 'Waiting for the school calendar', text: 'Your administrator needs to add the first term. Your papers will appear here once it’s ready.' };
  if (!term.teaching?.length) return {
    title: 'No teaching assignments for ' + (term.academic_year_name || 'this year'),
    text: 'Ask your administrator to assign your subjects and classes for this school year. Then refresh your papers.',
    other,
  };
  return { title: 'Your subjects are assigned', text: 'There are no papers for your classes this term yet. Ask your administrator to set up the exam, or select another term.', other };
}

/** No personal details or cached subject labels. Never read the old device-wide key. */
export function resumeKey(school: string, user: string, term: string) {
  return 'skulbase:mark-entry:v2:' + JSON.stringify([school, user, term]);
}
