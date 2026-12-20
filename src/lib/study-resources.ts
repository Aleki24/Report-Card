/** Shared study library contracts. The server makes all access decisions. */
export const PATH_LABELS = {
    STEM: 'STEM',
    SOCIAL_SCIENCES: 'Social Sciences',
    ARTS_SPORTS: 'Arts & Sports Science',
} as const;
export type Pathway = keyof typeof PATH_LABELS;
export const COVERS = {
    ocean: { name: 'Ocean', ink: '#113580', accent: '#85C9FF' },
    forest: { name: 'Forest', ink: '#085646', accent: '#71E7B6' },
    plum: { name: 'Violet', ink: '#493083', accent: '#CEAEFF' },
    sunset: { name: 'Sunset', ink: '#923A26', accent: '#FFCD7E' },
} as const;
export const coverLines = Array.from(
    { length: 13 },
    (_, i) => `M-25 ${76 + i * 7} Q 34 ${10 + i * 6} 87 ${68 + i * 4} T 210 ${22 + i * 8}`,
);
export type Cover = keyof typeof COVERS;
export interface Chapter {
    title: string;
    body: string;
}
export interface Target {
    subject_id: string;
    grade_id: string;
    pathway: Pathway | null;
}
export interface Draft extends Target {
    id?: string;
    revision?: number;
    title: string;
    summary: string;
    schools: string[];
    cover: Cover;
    chapters: Chapter[];
    published: boolean;
}
export interface Progress {
    chapter: number;
    finished: boolean;
}
export interface Book extends Target {
    id: string;
    title: string;
    subject: string;
    grade: string;
    summary: string;
    revision: number;
    chapter_count: number;
    cover: Cover;
    published: boolean;
    schools?: string[];
    progress?: Progress;
}
export interface Detail extends Book {
    chapters: Chapter[];
}
export interface School {
    id: string;
    name: string;
    grades: string[];
    subjects: string[];
}
export interface Catalogue {
    grades: { id: string; name: string; senior: boolean; subjects: string[] }[];
    subjects: { id: string; name: string; code: string }[];
    schools: School[];
}
export interface Library {
    books: Book[];
    catalogue?: Catalogue;
    audience: string;
}
export const libraryUrl = (owner: boolean) => (owner ? '/api/platform/resources' : '/api/school/resources');

export type Scope =
    | { kind: 'admin' }
    | { kind: 'teacher'; duties: Pick<Target, 'subject_id' | 'grade_id'>[] }
    | { kind: 'student'; grade: string; pathway: string | null; senior: boolean; enrolled: string[] };
export interface Offering {
    id: string;
    subject_type: string | null;
}

/** Recheck the exact school grant for every list, direct read and progress write. */
export function canReadSharedNote(
    note: Target & { published: boolean; study_note_schools: { school_id: string }[] },
    reader: { schoolId: string; scope: Scope; subjects: Map<string, Offering> },
) {
    return (
        note.published &&
        note.study_note_schools.some((link) => link.school_id === reader.schoolId) &&
        allowedBook(note, reader.scope, reader.subjects)
    );
}

/** Call only after checking publication and the school's explicit grant. */
export function allowedBook(book: Target, scope: Scope, offered: Map<string, Offering>) {
    const subject = offered.get(book.subject_id);
    if (!subject) return false;
    if (scope.kind === 'admin') return true;
    if (scope.kind === 'teacher')
        return scope.duties.some((d) => d.grade_id === book.grade_id && d.subject_id === book.subject_id);
    if (scope.grade !== book.grade_id || (book.pathway && (!scope.senior || book.pathway !== scope.pathway)))
        return false;
    // Senior electives and maths variants require an actual enrolment.
    // Lower grades without elective choices follow the school's grade catalogue.
    return (
        subject.subject_type === 'CORE' ||
        scope.enrolled.includes(subject.id) ||
        (!scope.senior && scope.enrolled.length === 0)
    );
}
export function eligibleSchools(catalogue: Catalogue, target: Target) {
    return catalogue.schools.filter(
        (s) => s.grades.includes(target.grade_id) && s.subjects.includes(target.subject_id),
    );
}
export function validateAudience(draft: Draft, catalogue: Catalogue): string | null {
    const grade = catalogue.grades.find((g) => g.id === draft.grade_id);
    if (!grade?.subjects.includes(draft.subject_id)) return 'Choose a subject offered in this grade.';
    if (!grade.senior && draft.pathway) return 'Only senior school notes can target a pathway.';
    if (draft.published && !draft.schools.length) return 'Select at least one school to publish.';
    const schools = new Set(eligibleSchools(catalogue, draft).map((s) => s.id));
    if (draft.schools.some((id) => !schools.has(id)))
        return 'Review the selected schools. Each must offer this grade and subject.';
    return null;
}
export function blankDraft(): Draft {
    return {
        title: '',
        summary: '',
        cover: 'ocean',
        grade_id: '',
        subject_id: '',
        pathway: null,
        schools: [],
        chapters: [{ title: '', body: '' }],
        published: false,
    };
}
export function editDraft(book: Detail): Draft {
    const { id, revision, grade_id, subject_id, pathway, title, summary, cover, published, chapters, schools } =
        book;
    return {
        id,
        revision,
        grade_id,
        subject_id,
        pathway,
        title,
        summary,
        cover,
        published,
        chapters,
        schools: schools ?? [],
    };
}
export function draftError(draft: Draft, catalogue: Catalogue) {
    if (!draft.title.trim() || draft.title.trim().length > 140) return 'Enter a title of up to 140 characters.';
    if (draft.summary.trim().length > 600) return 'Keep the introduction under 600 characters.';
    const audience = validateAudience(draft, catalogue);
    if (audience) return audience;
    if (!draft.chapters.length || draft.chapters.length > 60) return 'Use 1 to 60 chapters.';
    for (const [index, chapter] of draft.chapters.entries()) {
        if (!chapter.title.trim() || chapter.title.trim().length > 140 || chapter.body.length > 40000)
            return (
                'Check chapter ' + (index + 1) + '. Add a short heading and keep the text under 40,000 characters.'
            );
        if (draft.published && !chapter.body.trim())
            return 'Add notes to chapter ' + (index + 1) + ' before publishing.';
    }
    return draft.chapters.reduce((n, c) => n + c.body.length, 0) > 250000
        ? 'Split these notes into smaller books of up to 250,000 characters.'
        : null;
}
export function shelves(books: Book[], query: string, subject: string) {
    const q = query.trim().toLowerCase();
    const groups = new Map<string, Book[]>();
    for (const b of books) {
        if (subject && subject !== b.subject_id) continue;
        if (
            q &&
            ![b.subject, b.title, b.grade, b.summary, b.pathway && PATH_LABELS[b.pathway]]
                .join(' ')
                .toLowerCase()
                .includes(q)
        )
            continue;
        const group = groups.get(b.subject_id) ?? [];
        group.push(b);
        groups.set(b.subject_id, group);
    }
    return Array.from(groups.values()).sort((a, b) => a[0].subject.localeCompare(b[0].subject));
}
export const chapterLabel = (n: number) => n + (n === 1 ? ' chapter' : ' chapters');
export const audienceLabel = (book: Book) =>
    [book.grade, book.pathway && PATH_LABELS[book.pathway]].filter(Boolean).join(' · ');
export function moveChapter(chapters: Chapter[], index: number, by: -1 | 1) {
    const moved = [...chapters];
    if (index + by < 0 || index + by >= chapters.length) return chapters;
    moved.splice(index + by, 0, ...moved.splice(index, 1));
    return moved;
}
