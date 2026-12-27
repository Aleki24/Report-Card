import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCaller, getCurrentAcademicYearId } from '@/lib/auth-server';
import { HttpError } from '@/lib/platform/access';
import { createSupabaseAdmin } from '@/lib/supabase-admin';
import { teachingDuties } from '@/lib/teacher-utils';
import { fetchAllRows, embedOne, isUuid } from '@/lib/postgrest';
import { hasLeftSchool } from '@/lib/student/status-access';
import { BAND_BY_LEVEL, catalogueLevelForGrade } from '@/lib/standard-subjects';
import { SCHOOL_SUBJECT_VIEW } from '@/lib/school-subjects';
import {
    canReadSharedNote,
    draftError,
    legacyChapter,
    studyFiles,
    studyFileKind,
    STUDY_FILE_TYPES,
    STUDY_FILE_LIMIT,
    type StudyFile,
    type Book,
    type Catalogue,
    type Chapter,
    type Draft,
    type Scope,
} from '@/lib/study-resources';

type Db = ReturnType<typeof createSupabaseAdmin>;
export const libraryResponse = (data: unknown) =>
    NextResponse.json({ data }, { headers: { 'Cache-Control': 'private, no-store' } });
const missing = () => new HttpError(404, 'These notes are unavailable. Refresh your resources.');
async function all<T>(
    build: () => { range: (a: number, b: number) => PromiseLike<{ data: T[] | null; error: unknown }> },
) {
    const res = await fetchAllRows(build);
    if (res.error) throw res.error;
    if (res.truncated) throw new HttpError(503, 'The catalogue is too large to load at once.');
    return res.rows;
}
export async function catalogue(db: Db): Promise<Catalogue> {
    const [schools, streams, grades, subjects, offerings] = await Promise.all([
        all(() =>
            db.from('schools').select('id,name').eq('approval_status', 'APPROVED').order('name').order('id'),
        ),
        all(() => db.from('grade_streams').select('school_id,grade_id').order('id')),
        all(() =>
            db.from('grades').select('id,code,name_display,academic_level_id').order('numeric_order').order('id'),
        ),
        all(() => db.from('subjects').select('id,name,code,band,academic_level_id').order('name').order('id')),
        all(() => db.from(SCHOOL_SUBJECT_VIEW).select('id,school_id').order('school_id').order('id')),
    ]);
    const linked = new Map<string, { id: string; name: string; grades: string[]; subjects: string[] }>(
        schools.map((s) => [s.id, { ...s, grades: [], subjects: [] }]),
    );
    for (const s of streams) {
        const school = linked.get(s.school_id);
        if (school && !school.grades.includes(s.grade_id)) school.grades.push(s.grade_id);
    }
    for (const o of offerings) linked.get(o.school_id)?.subjects.push(o.id);
    return {
        supportsSubStrands: true,
        schools: [...linked.values()],
        subjects: subjects.map(({ id, name, code }) => ({ id, name, code })),
        grades: grades.map((g) => {
            const level = catalogueLevelForGrade(g);
            return {
                id: g.id,
                name: g.name_display,
                senior: level === 'CBC_SENIOR_SCHOOL',
                subjects: subjects
                    .filter(
                        (s) =>
                            s.academic_level_id === g.academic_level_id &&
                            (!s.band || (level && BAND_BY_LEVEL[level] === s.band)),
                    )
                    .map((s) => s.id),
            };
        }),
    };
}
type Reader = {
    schoolId: string;
    userId: string;
    scope: Scope;
    audience: string;
    subjects: Map<string, { id: string; subject_type: string | null }>;
};
export async function reader(db: Db): Promise<Reader> {
    const caller = await getCaller();
    if (!caller) throw new HttpError(401, 'Sign in to read your notes.');
    const { schoolId, userId, role } = caller;
    if (!schoolId || !['ADMIN', 'CLASS_TEACHER', 'SUBJECT_TEACHER', 'STUDENT'].includes(role))
        throw new HttpError(403, 'Resources are for school administrators, teachers and learners.');
    const { data: school, error } = await db
        .from('schools')
        .select('id')
        .eq('id', schoolId)
        .eq('approval_status', 'APPROVED')
        .maybeSingle();
    if (error) throw error;
    if (!school) throw new HttpError(403, 'Your school must be approved to read resources.');
    const offerings = await all(() =>
        db.from(SCHOOL_SUBJECT_VIEW).select('id,subject_type').eq('school_id', schoolId).order('id'),
    );
    const base = { userId, schoolId, subjects: new Map(offerings.map((o) => [o.id, o])) };
    if (role === 'ADMIN') return { ...base, scope: { kind: 'admin' }, audience: 'Shared with your school' };
    if (role !== 'STUDENT') {
        const year = await getCurrentAcademicYearId(db, schoolId);
        const duties = year ? await teachingDuties(userId, schoolId, [year]) : [];
        return { ...base, scope: { kind: 'teacher', duties }, audience: 'Your teaching subjects and grades' };
    }
    const student = await db
        .from('students')
        .select('status,current_grade_stream_id,pathway')
        .eq('id', userId)
        .eq('school_id', schoolId)
        .maybeSingle();
    if (student.error) throw student.error;
    if (!student.data || hasLeftSchool(student.data.status))
        throw new HttpError(403, 'An active school enrolment is required.');
    if (!student.data.current_grade_stream_id)
        throw new HttpError(403, 'Ask your school to assign you to a class to see your notes.');
    const [stream, enrolled] = await Promise.all([
        db
            .from('grade_streams')
            .select('grade_id,grades(code,name_display)')
            .eq('school_id', schoolId)
            .eq('id', student.data.current_grade_stream_id)
            .maybeSingle(),
        db.from('student_subjects').select('subject_id').eq('student_id', userId).eq('school_id', schoolId),
    ]);
    if (stream.error || enrolled.error) throw stream.error ?? enrolled.error;
    const grade = embedOne(stream.data?.grades);
    if (!stream.data || !grade) throw new HttpError(403, 'Your school needs to confirm your class.');
    const senior = catalogueLevelForGrade(grade) === 'CBC_SENIOR_SCHOOL';
    const pathway = student.data.pathway;
    return {
        ...base,
        audience: grade.name_display + ' · Your subjects',
        scope: {
            kind: 'student',
            grade: stream.data.grade_id,
            pathway,
            senior,
            enrolled: (enrolled.data ?? []).map((s) => s.subject_id),
        },
    };
}

const fields =
    'id,subject_id,grade_id,pathway,title,summary,cover,published,revision,chapter_count,subjects(name),grades(name_display)';
export async function getBooks(db: Db, current: Reader | null, id: string | null, outline = false) {
    if (id !== null && !isUuid(id)) throw missing();
    // An inner join restricts rows to this school before filtering the class and subject.
    // Never include other schools' grants in reader responses. Fetch text only on open.
    const select =
        fields +
        (current ? ',study_note_schools!inner(school_id)' : ',study_note_schools(school_id)') +
        (id ? ',chapters' : '');
    type Row = Omit<Book, 'subject' | 'grade'> & {
        subjects: { name: string };
        grades: { name_display: string };
        study_note_schools: { school_id: string }[];
        chapters?: Chapter[];
    };
    const records = await all<Row>(() => {
        let q = db.from('study_notes').select(select).order('updated_at', { ascending: false }).order('id');
        if (id) q = q.eq('id', id);
        if (current) q = q.eq('published', true).eq('study_note_schools.school_id', current.schoolId);
        if (current?.scope.kind === 'student') q = q.eq('grade_id', current.scope.grade);
        return q.returns<Row[]>();
    });
    const books = records
        .filter((b) => !current || canReadSharedNote(b, current))
        .map(({ study_note_schools, subjects, grades, ...b }) => ({
            ...b,
            ...(!outline && b.chapters ? { chapters: b.chapters.map(legacyChapter) } : {}),
            subject: subjects.name,
            grade: grades.name_display,
            ...(current ? {} : { schools: study_note_schools.map((s) => s.school_id) }),
        }));
    if (id && !books.length) throw missing();
    if (!current || !books.length) return books;
    const progress = await all(() => {
        const q = db
            .from('study_reading')
            .select('note_id,chapter,finished,revision')
            .eq('user_id', current.userId)
            .eq('school_id', current.schoolId)
            .order('note_id');
        return id ? q.eq('note_id', id) : q;
    });
    const byId = new Map(progress.map((p) => [p.note_id, p]));
    return books.map((b) => {
        const last = byId.get(b.id);
        return last && last.revision === b.revision && last.chapter >= 0 && last.chapter < b.chapter_count
            ? { ...b, progress: { chapter: last.chapter, finished: last.finished } }
            : b;
    });
}
const fileSchema = z
    .object({
        id: z.string().uuid(),
        extension: z.enum(['pdf', 'jpg', 'png']),
        name: z
            .string()
            .max(100)
            .regex(/^[a-zA-Z0-9 _-]+\.(?:jpg|pdf|png)$/),
        size: z.number().int().min(1).max(STUDY_FILE_LIMIT),
    })
    .refine((f) => f.name.endsWith('.' + f.extension));
const section = z.object({
    files: z.array(fileSchema).max(5).optional(),
    title: z.string().trim().min(1).max(140),
    body: z.string().trim().max(40000),
});
const input = z.object({
    id: z.string().uuid().optional(),
    revision: z.number().int().positive().optional(),
    published: z.boolean(),
    title: z.string().trim().min(1).max(140),
    summary: z.string().trim().max(600),
    grade_id: z.string().uuid(),
    subject_id: z.string().uuid(),
    cover: z.enum(['ocean', 'forest', 'plum', 'sunset']),
    pathway: z.enum(['STEM', 'SOCIAL_SCIENCES', 'ARTS_SPORTS']).nullable(),
    schools: z.array(z.string().uuid()).max(5000),
    chapters: z
        .array(section.extend({ subStrands: z.array(section).max(60).optional() }))
        .min(1)
        .max(60),
});
export async function saveBook(db: Db, editor: string, raw: unknown) {
    const parsed = input.safeParse(raw);
    if (!parsed.success) throw new HttpError(400, 'Check your subject, grade, schools and chapter text.');
    const draft: Draft = parsed.data;
    const issue = draftError(draft, await catalogue(db));
    if (issue) throw new HttpError(400, issue);
    // An older editor only saw a flattened copy. Never overwrite an outline
    // with that copy. The RPC still compares the revision on every update.
    if (draft.id && !draft.chapters.some((c) => c.subStrands)) {
        const { data: existing, error: lookupError } = await db
            .from('study_notes')
            .select('chapters')
            .eq('id', draft.id)
            .maybeSingle();
        if (lookupError) throw lookupError;
        if ((existing?.chapters as Chapter[] | undefined)?.some((c) => c.subStrands?.length || c.files?.length))
            throw new HttpError(409, 'Open this book in the updated app to edit its sub-strands.');
    }
    await checkFiles(db, draft);
    const { data, error } = await db.rpc('save_study_note', { p_note: draft, p_editor: editor });
    if (error?.code === '40001')
        throw new HttpError(409, 'A newer version exists. Reopen these notes to edit the latest version.');
    if (error?.code === '22023') throw new HttpError(400, 'Check which schools offer this subject and grade.');
    if (error) throw error;
    return { id: data };
}
export async function recordReading(db: Db, current: Reader, raw: unknown) {
    const parsed = z
        .object({
            id: z.string().uuid(),
            revision: z.number().int().positive(),
            chapter: z.number().int().min(0),
            finished: z.boolean(),
        })
        .safeParse(raw);
    if (!parsed.success) throw new HttpError(400, 'Choose a valid chapter.');
    const { id, revision, chapter, finished } = parsed.data;
    const { data: note, error } = await db
        .from('study_notes')
        .select('published,revision,chapter_count,grade_id,subject_id,pathway,study_note_schools!inner(school_id)')
        .eq('id', id)
        .eq('published', true)
        .eq('study_note_schools.school_id', current.schoolId)
        .maybeSingle();
    if (error) throw error;
    if (!note || !canReadSharedNote(note, current)) throw missing();
    if (note.revision !== revision) throw new HttpError(409, 'These notes changed. Reopen them to continue.');
    if (chapter >= note.chapter_count || (finished && chapter !== note.chapter_count - 1))
        throw new HttpError(400, 'Check the chapter number.');
    const saved = await db.from('study_reading').upsert(
        {
            note_id: id,
            revision,
            chapter,
            finished,
            user_id: current.userId,
            school_id: current.schoolId,
            updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,school_id,note_id' },
    );
    if (saved.error) throw saved.error;
    return { chapter, finished };
}

// UUIDv8 marks new private objects. Existing UUIDv4 references stay on Supabase.
const inR2 = (file: StudyFile) => file.id[14] === '8';
const bucket = 'study-note-files';
const objectName = (file: StudyFile) => file.id + '.' + file.extension;

export async function uploadStudyFile(db: Db, request: Request) {
    const book = new URL(request.url).searchParams.get('book');
    if (!book || !isUuid(book)) throw missing();
    const { data, error } = await db.from('study_notes').select('id').eq('id', book).maybeSingle();
    if (error) throw error;
    if (!data) throw missing();
    if (Number(request.headers.get('content-length')) > STUDY_FILE_LIMIT + 65536)
        throw new HttpError(413, 'Choose a file up to 3 MB.');
    const form = await request.formData().catch(() => null);
    const part = form?.get('file');
    if (!part || typeof part === 'string' || !part.size || part.size > STUDY_FILE_LIMIT)
        throw new HttpError(400, 'Choose a PDF, JPG or PNG up to 3 MB.');
    const bytes = new Uint8Array(await part.arrayBuffer());
    const extension = studyFileKind(bytes);
    if (!extension) throw new HttpError(400, 'Choose a PDF, JPG or PNG file.');
    const base =
        part.name
            .replace(/\.[^.]*$/, '')
            .replace(/[^a-z0-9 _-]/gi, '')
            .trim()
            .slice(0, 90) || 'Study notes';
    const file: StudyFile = {
        id: process.env.R2_STUDY === 'true' ? crypto.randomUUID().replace(/^(.{14})4/, (_, prefix) => prefix + '8') : crypto.randomUUID(),
        extension,
        name: base + '.' + extension,
        size: bytes.length,
    };
    if (inR2(file)) {
        const { objects } = await import('./storage/r2');
        await objects(bucket).put(book + '/' + objectName(file), bytes, STUDY_FILE_TYPES[extension]);
        return libraryResponse(file);
    }
    const uploaded = await db.storage
        .from(bucket)
        .upload(book + '/' + objectName(file), bytes, { contentType: STUDY_FILE_TYPES[extension], upsert: false });
    if (uploaded.error) throw uploaded.error;
    return libraryResponse(file);
}

// Every download checks the current grant, class, subject and pathway and
// matches the file against the current revision. No persistent storage URL.
export async function downloadStudyFile(db: Db, current: Reader | null, request: Request) {
    const params = new URL(request.url).searchParams;
    const book = params.get('book'),
        id = params.get('file');
    if (!book || !id || !isUuid(book) || !isUuid(id)) throw missing();
    const [detail] = await getBooks(db, current, book, true);
    let file = studyFiles(detail.chapters ?? []).find((f) => f.id === id);
    // Only a verified platform owner can preview an upload before saving.
    if (!current && !file) {
        const staged = fileSchema.safeParse({
            id,
            extension: params.get('type'),
            name: params.get('name'),
            size: Number(params.get('size')),
        });
        if (staged.success) file = staged.data;
    }
    if (!file) throw missing();
    const key = book + '/' + objectName(file);
    const storage = await import('./storage/r2');
    const privateBlob = inR2(file) ? new Blob([await storage.readBytes(bucket, key, STUDY_FILE_LIMIT)])
        : await storage.historical(bucket, key, STUDY_FILE_LIMIT);
    const { data, error } = privateBlob ? { data: privateBlob, error: null } : await db.storage.from(bucket).download(key);
    if (error || !data) throw missing();
    const bytes = new Uint8Array(await data.arrayBuffer());
    if (bytes.length !== file.size || studyFileKind(bytes) !== file.extension) throw missing();
    return new NextResponse(Buffer.from(bytes), {
        headers: {
            'Content-Type': STUDY_FILE_TYPES[file.extension],
            'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': "default-src 'none'; sandbox",
            'Content-Disposition': 'attachment; filename="' + file.name + '"',
            'Cache-Control': 'private, no-store',
        },
    });
}

async function checkFiles(db: Db, draft: Draft) {
    const files = studyFiles(draft.chapters);
    if (!files.length) return;
    if (!draft.id) throw new HttpError(400, 'Create your book before attaching files.');
    // Only files uploaded inside this book can be linked. Check in batches
    // so a pasted id cannot expose an object from another book.
    const bucketRef = db.storage.from(bucket);
    const pending = new Map(files.map((file) => [objectName(file), file]));
    for (const [name, file] of pending) {
        if (!inR2(file)) continue;
        const { objects } = await import('./storage/r2');
        const meta = await objects(bucket).head(draft.id + '/' + name);
        if (meta.ContentLength !== file.size || meta.ContentType !== STUDY_FILE_TYPES[file.extension])
            throw new HttpError(400, 'An attachment is unavailable.');
        pending.delete(name);
    }
    for (let offset = 0; pending.size; offset += 100) {
        const { data, error } = await bucketRef.list(draft.id, {
            limit: 100,
            offset,
            sortBy: { column: 'name', order: 'asc' },
        });
        if (error) throw error;
        for (const obj of data) {
            const file = pending.get(obj.name);
            if (
                file &&
                Number(obj.metadata?.size) === file.size &&
                obj.metadata?.mimetype === STUDY_FILE_TYPES[file.extension]
            )
                pending.delete(obj.name);
        }
        if (data.length < 100) break;
    }
    if (pending.size) throw new HttpError(400, 'An attachment is unavailable. Remove it and attach it again.');
}
