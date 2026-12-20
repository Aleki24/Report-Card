import test from 'node:test';
import assert from 'node:assert/strict';
import {
    allowedBook,
    canReadSharedNote,
    audienceLabel,
    blankDraft,
    chapterLabel,
    draftError,
    editDraft,
    eligibleSchools,
    moveChapter,
    shelves,
    validateAudience,
} from '../src/lib/study-resources.ts';

const offerings = new Map([
    ['bio', { id: 'bio', subject_type: 'OPTIONAL' }],
    ['english', { id: 'english', subject_type: 'CORE' }],
    ['maths', { id: 'maths', subject_type: 'ESSENTIAL' }],
]);
const senior = { kind: 'student', senior: true, grade: '11', pathway: 'STEM', enrolled: ['bio'] };
const book = {
    ...blankDraft(),
    id: 'genetics',
    revision: 2,
    subject_id: 'bio',
    subject: 'Biology',
    grade_id: '11',
    grade: 'Grade 11',
    pathway: 'STEM',
    published: true,
    title: 'Genes and inheritance',
    summary: 'Why do traits vary?',
    schools: ['s1'],
    chapters: [
        { title: 'Cells', body: '## Cell division' },
        { title: 'DNA', body: '> Key point' },
    ],
};
const english = {
    ...book,
    id: 'essay',
    subject: 'English',
    subject_id: 'english',
    title: 'Writing',
    pathway: null,
};
const catalogue = {
    grades: [
        { id: '11', senior: true, subjects: ['bio', 'english'] },
        { id: '7', senior: false, subjects: ['english'] },
    ],
    schools: [
        { id: 's1', name: 'Hill School', subjects: ['bio', 'english'], grades: ['11'] },
        { id: 's2', name: 'Hill School', subjects: ['bio'], grades: ['10'] },
        { id: 's3', name: 'Lake School', subjects: ['english'], grades: ['11', '7'] },
    ],
};

test('every reader needs a published note and an explicit grant to their own school', () => {
    const note = { ...book, study_note_schools: [{ school_id: 's1' }] };
    for (const scope of [senior, { kind: 'admin' }, { kind: 'teacher', duties: [book] }]) {
        const reader = { scope, subjects: offerings, schoolId: 's1' };
        assert.equal(canReadSharedNote(note, reader), true);
        assert.equal(canReadSharedNote({ ...note, published: false }, reader), false);
        assert.equal(canReadSharedNote({ ...note, study_note_schools: [] }, reader), false);
        assert.equal(canReadSharedNote(note, { ...reader, schoolId: 's2' }), false);
    }
});
test('owner must select eligible schools by id, at the correct grade and subject', () => {
    assert.deepEqual(
        eligibleSchools(catalogue, book).map((s) => s.id),
        ['s1'],
    );
    assert.equal(validateAudience(book, catalogue), null);
    for (const schools of [[], ['s2'], ['s1', 's3'], ['unknown']])
        assert.ok(validateAudience({ ...book, schools }, catalogue));
    assert.ok(validateAudience({ ...book, grade_id: '7' }, catalogue));
    assert.ok(validateAudience({ ...english, grade_id: '7', pathway: 'STEM', schools: ['s3'] }, catalogue));
});
test('valid drafts may be incomplete but publication requires school grants and all chapter text', () => {
    const partial = { ...book, published: false, schools: [], chapters: [{ title: 'Cells', body: ' ' }] };
    assert.equal(draftError(partial, catalogue), null);
    assert.match(draftError({ ...partial, published: true, schools: ['s1'] }, catalogue), /chapter 1/);
    assert.equal(draftError(book, catalogue), null);
    assert.ok(draftError({ ...book, chapters: [] }, catalogue));
    assert.ok(draftError({ ...book, chapters: [{ title: 'Cells', body: 'x'.repeat(40001) }] }, catalogue));
    assert.ok(
        draftError({ ...book, chapters: Array(7).fill({ title: 'Cells', body: 'x'.repeat(40000) }) }, catalogue),
    );
});
test('senior notes require grade, matching pathway and the actual subject choice', () => {
    assert.equal(allowedBook(book, senior, offerings), true);
    for (const mismatch of [
        { grade: '10' },
        { pathway: null },
        { pathway: 'ARTS_SPORTS' },
        { enrolled: [] },
        { enrolled: ['maths'] },
    ])
        assert.equal(allowedBook(book, { ...senior, ...mismatch }, offerings), false);
    assert.equal(
        allowedBook({ ...book, pathway: null }, { ...senior, pathway: 'SOCIAL_SCIENCES' }, offerings),
        true,
    );
    assert.equal(allowedBook(english, { ...senior, enrolled: [] }, offerings), true);
    assert.equal(allowedBook({ ...book, subject_id: 'maths' }, senior, offerings), false);
    assert.equal(
        allowedBook({ ...book, subject_id: 'maths' }, { ...senior, enrolled: ['maths'] }, offerings),
        true,
    );
});
test('lower grades without elective lists follow their grade catalogue but never a senior pathway', () => {
    const student = { ...senior, senior: false, grade: '7', enrolled: [] };
    const notes = { ...book, grade_id: '7', pathway: null };
    assert.equal(allowedBook(notes, student, offerings), true);
    assert.equal(allowedBook({ ...notes, pathway: 'STEM' }, student, offerings), false);
    assert.equal(allowedBook(notes, { ...student, enrolled: ['maths'] }, offerings), false);
});
test('teacher duties match as pairs, never all combinations of grades and subjects', () => {
    const teacher = {
        kind: 'teacher',
        duties: [
            { subject_id: 'bio', grade_id: '11' },
            { subject_id: 'english', grade_id: '10' },
        ],
    };
    assert.equal(allowedBook(book, teacher, offerings), true);
    assert.equal(allowedBook(english, teacher, offerings), false);
    assert.equal(allowedBook({ ...book, grade_id: '10' }, teacher, offerings), false);
    assert.equal(allowedBook(book, { kind: 'teacher', duties: [] }, offerings), false);
    for (const scope of [senior, teacher, { kind: 'admin' }])
        assert.equal(allowedBook(book, scope, new Map()), false);
});
test('editing preserves revision and audience but excludes reader data and reorders whole chapters', () => {
    const draft = editDraft({ ...book, progress: { chapter: 1, finished: true } });
    assert.equal('progress' in draft, false);
    assert.equal(draft.revision, 2);
    assert.deepEqual(draft.schools, ['s1']);
    assert.deepEqual(moveChapter(draft.chapters, 1, -1), [book.chapters[1], book.chapters[0]]);
    assert.equal(moveChapter(draft.chapters, 0, -1), draft.chapters);
    assert.equal(book.chapters[0].title, 'Cells');
});
test('subject shelves use identifiers even for identical names and search the summary and pathway', () => {
    const other = { ...book, subject_id: 'bio-junior', pathway: null, summary: '', grade: 'Grade 7' };
    const books = [english, book, other];
    assert.equal(shelves(books, '', '').length, 3);
    assert.deepEqual(shelves(books, '', 'bio'), [[book]]);
    assert.deepEqual(shelves(books, ' sTeM ', ''), [[book]]);
    assert.deepEqual(shelves(books, 'traits', 'bio'), [[book]]);
    assert.equal(audienceLabel(book), 'Grade 11 · STEM');
    assert.equal(chapterLabel(1), '1 chapter');
});
