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
export interface SubStrand {
    files?: StudyFile[];
    title: string;
    body: string;
}
export interface Chapter extends SubStrand {
    subStrands?: SubStrand[];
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
    supportsSubStrands?: boolean;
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
    const files = studyFiles(draft.chapters);
    if (files.length > 100) return 'Use up to 100 attachments per book.';
    if (new Set(files.map((f) => f.id)).size !== files.length) return 'Attach each file only once.';
    for (const [index, chapter] of draft.chapters.entries()) {
        if (!chapter.title.trim() || chapter.title.trim().length > 140 || chapter.body.length > 40000)
            return (
                'Check chapter ' + (index + 1) + '. Add a short heading and keep the text under 40,000 characters.'
            );
        const items = chapter.subStrands ?? [];
        if (items.length && !catalogue.supportsSubStrands) return 'Refresh the library before saving sub-strands.';
        if (items.length > 60) return 'Keep up to 60 sub-strands in chapter ' + (index + 1) + '.';
        const names = new Set<string>();
        for (const [i, item] of items.entries()) {
            const name = titleKey(item.title);
            const where = 'chapter ' + (index + 1) + ', sub-strand ' + (i + 1);
            if (!name || item.title.trim().length > 140) return 'Add a short title to ' + where + '.';
            if (names.has(name)) return 'Choose a different title for ' + where + '.';
            names.add(name);
            if (item.body.length > 40000) return 'Keep the notes under 40,000 characters in ' + where + '.';
            if (draft.published && !item.body.trim()) return 'Add notes to ' + where + ' before publishing.';
        }
        if (draft.published && !items.length && !chapter.body.trim())
            return 'Add notes to chapter ' + (index + 1) + ' before publishing.';
    }
    return draft.chapters.reduce((n, c) => n + legacyChapter(c).body.length, 0) > 250000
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
export function moveChapter<T extends SubStrand>(chapters: T[], index: number, by: -1 | 1) {
    const moved = [...chapters];
    if (index + by < 0 || index + by >= chapters.length) return chapters;
    moved.splice(index + by, 0, ...moved.splice(index, 1));
    return moved;
}

/** Older apps can still read the whole chapter, using the original heading syntax. */
export function legacyChapter({ title, body, subStrands = [] }: Chapter): Chapter {
    return {
        title,
        body: [body, ...subStrands.map((s) => '## ' + s.title + '\n' + s.body)].filter(Boolean).join('\n\n'),
    };
}
const titleKey = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();
export function populateSubStrands(items: SubStrand[], list: string) {
    const used = new Set(items.map((s) => titleKey(s.title)));
    const added: SubStrand[] = [];
    for (const title of list.split(/\r?\n/).map((s) => s.trim())) {
        const key = titleKey(title);
        if (!key || used.has(key)) continue;
        if (title.length > 140) throw new Error('Keep each sub-strand title under 140 characters.');
        used.add(key);
        added.push({ title, body: '' });
    }
    if (!added.length) throw new Error('Enter at least one new sub-strand name.');
    if (added.length + items.length > 60) throw new Error('Each chapter can have up to 60 sub-strands.');
    return [...items, ...added];
}

export function subCount(chapter: Chapter) {
    const n = chapter.subStrands?.length ?? 0;
    return n === 1 ? '1 sub-strand' : n + ' sub-strands';
}

// One selection shared by the editor and outline. Reorder the whole subtree,
// and keep the selected chapter or sub-strand in view after it moves.
export function bookWorkspace(
    chapters: Chapter[],
    index: number,
    sub: number | null,
    save: (chapters: Chapter[]) => void,
    select: (chapter: number, sub: number | null) => void,
) {
    const chapter = chapters[index];
    const items = chapter.subStrands ?? [];
    const item = sub === null ? null : items[sub];
    function update(change: Partial<Chapter>) {
        save(chapters.map((c, i) => (i === index ? { ...chapter, ...change } : c)));
    }
    function addChapter() {
        save([...chapters, { title: '', body: '' }]);
        select(chapters.length, null);
    }
    function addTopics(list: string) {
        update({ subStrands: populateSubStrands(items, list) });
        select(index, items.length);
    }
    function write(change: Partial<SubStrand>) {
        if (sub === null) update(change);
        else update({ subStrands: items.map((s, i) => (i === sub ? { ...s, ...change } : s)) });
    }
    function move(by: -1 | 1) {
        if (sub === null) {
            if (!chapters[index + by]) return;
            save(moveChapter(chapters, index, by));
            select(index + by, null);
        } else {
            if (!items[sub + by]) return;
            update({ subStrands: moveChapter(items, sub, by) });
            select(index, sub + by);
        }
    }
    function remove() {
        if (sub === null) {
            if (chapters.length === 1) return;
            save(chapters.filter((_, i) => i !== index));
            select(Math.min(index, chapters.length - 2), null);
        } else {
            update({ subStrands: items.filter((_, i) => i !== sub) });
            select(index, null);
        }
    }
    return {
        chapter,
        items,
        active: item ?? chapter,
        addChapter,
        addTopics,
        write,
        move,
        remove,
        name: sub === null ? 'chapter' : 'sub-strand',
        canRemove: sub !== null || chapters.length > 1,
        canMoveUp: (sub ?? index) > 0,
        canMoveDown: sub === null ? index < chapters.length - 1 : sub < items.length - 1,
    };
}

/** Display the same text and attachments in owner preview and the two readers. */
export const STUDY_FILE_TYPES = {
    pdf: 'application/pdf',
    jpg: 'image/jpeg',
    png: 'image/png',
} as const;
export type StudyFile = { id: string; name: string; size: number; extension: keyof typeof STUDY_FILE_TYPES };
export const STUDY_FILE_LIMIT = 3 * 1024 * 1024;
export const studyFileUrl = (owner: boolean, book: string, file: StudyFile) =>
    libraryUrl(owner) +
    '/files?book=' +
    encodeURIComponent(book) +
    '&file=' +
    encodeURIComponent(file.id) +
    (owner ? '&type=' + file.extension + '&size=' + file.size + '&name=' + encodeURIComponent(file.name) : '');
export function studyFiles(chapters: Chapter[]) {
    return chapters.flatMap((chapter) => [
        ...(chapter.files ?? []),
        ...(chapter.subStrands ?? []).flatMap((s) => s.files ?? []),
    ]);
}
export function studyFileKind(bytes: Uint8Array) {
    if ([0x25, 0x50, 0x44, 0x46, 0x2d].every((v, i) => bytes[i] === v)) return 'pdf';
    if ([0xff, 0xd8, 0xff].every((v, i) => bytes[i] === v)) return 'jpg';
    if ([137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v)) return 'png';
    return null;
}
export const textTools = {
    Heading: '## ',
    Subheading: '### ',
    'Key point': '> ',
    Bullet: '- ',
    Number: '1. ',
} as const;
export type NoteBlock = {
    kind: 'heading' | 'subheading' | 'key' | 'bullet' | 'number' | 'paragraph' | 'code';
    text: string;
    marker?: string;
};
export function noteBlocks(body: string): NoteBlock[] {
    function parse(line: string): NoteBlock {
        const match = /^(#{1,3}|>|[-*•]|\d+[.)])\s+(.+)$/.exec(line);
        if (!match) return { kind: 'paragraph', text: line };
        const [, marker, text] = match;
        if (marker === '###') return { kind: 'subheading', text };
        if (marker.startsWith('#')) return { kind: 'heading', text };
        if (marker === '>') return { kind: 'key', text };
        if (/^\d/.test(marker)) return { kind: 'number', text, marker };
        return { kind: 'bullet', text, marker: '•' };
    }
    const blocks: NoteBlock[] = [];
    // Consecutive lines with a code prefix preserve spaces including Python indentation.
    let code: string[] = [];
    for (const line of body.split(/\r?\n/)) {
        if (line.startsWith('| ')) {
            code.push(line.slice(2));
            continue;
        }
        if (code.length) {
            blocks.push({ kind: 'code', text: code.join('\n') });
            code = [];
        }
        if (line.trim()) blocks.push(parse(line.trim()));
    }
    if (code.length) blocks.push({ kind: 'code', text: code.join('\n') });
    return blocks;
}
export function formatLines(body: string, start: number, end: number, prefix: string) {
    const from = start === 0 ? 0 : body.lastIndexOf('\n', start - 1) + 1;
    const next = body.indexOf('\n', Math.max(start, end - 1));
    const to = next === -1 ? body.length : next;
    const lines = body.slice(from, to).split('\n');
    const formatted = lines
        .map(
            (line, i) =>
                (prefix === '1. ' ? String(i + 1) + '. ' : prefix) +
                line.replace(/^(?:#{1,3}|>|[-*•]|\d+[.)])\s+/, ''),
        )
        .join('\n');
    return { body: body.slice(0, from) + formatted + body.slice(to), cursor: from + formatted.length };
}
