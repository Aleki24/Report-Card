import test from 'node:test';
import assert from 'node:assert/strict';
import { isExamVisibleToTeacher, canReleaseExam } from '../src/lib/marks/paper-access.ts';
import { teacherPapers, teachingHint, resumeKey, termLabel } from '../src/lib/marks/teaching.ts';
import { examRosterUrl } from '../src/lib/marks/roster-url.ts';
import { enqueueBatch, loadQueue, flushQueue } from '../src/lib/offline-marks.ts';
import { assignedStreams } from '../src/lib/marks/teaching-scope.ts';
import { collectGrants } from '../src/lib/platform/permissions.ts';

const duty = { subject_id: 'computing', grade_id: '11', grade_stream_id: null };
const base = { isClassTeacher: false, classTeacherGrades: [], classTeacherStreams: [], isSubjectTeacher: true, subjectTeacherAssignments: [duty] };
const paper = { ...duty, id: 'computer-paper', subject_name: 'Computer', grade_name: 'Grade 11', exam_type: 'OPENER', term_id: 'T1', can_release: true };
const other = { ...paper, id: 'english-paper', subject_id: 'english', subject_name: 'English', created_by_teacher_id: 'me' };

test('old creator ids, other subjects, other grades and missing years confer no exam rights', () => {
  for (const item of [other, { ...paper, grade_id: '10' }]) {
    assert.equal(isExamVisibleToTeacher(item, base), false);
    assert.equal(canReleaseExam(item, base), false);
  }
  assert.equal(isExamVisibleToTeacher(paper, undefined), false);
  assert.equal(canReleaseExam(paper, base), true);
  assert.equal(canReleaseExam(paper, { ...base, subjectTeacherAssignments: [] }), false);
});

test('stream teachers can mark shared papers, and only release papers they cover', () => {
  const north = { ...base, subjectTeacherAssignments: [{ ...duty, grade_stream_id: 'north' }] };
  assert.equal(isExamVisibleToTeacher(paper, north), true);
  assert.equal(canReleaseExam(paper, north), false);
  assert.equal(canReleaseExam({ ...paper, grade_stream_id: 'north' }, north), true);
  assert.equal(isExamVisibleToTeacher({ ...paper, grade_stream_id: 'south' }, north), false);
  assert.equal(canReleaseExam({ ...paper, grade_stream_id: 'south' }, base), true);
  assert.equal(canReleaseExam(other, { ...base, isClassTeacher: true, classTeacherGrades: ['11'] }), true);
});

test('private resume keys and live term lists exclude other accounts, schools, stale terms and reassigned papers', () => {
  const key = resumeKey('a', 'me', 'T1');
  assert.notEqual(key, resumeKey('a', 'you', 'T1'));
  assert.notEqual(key, resumeKey('b', 'me', 'T1'));
  assert.notEqual(key, resumeKey('a', 'me', 'T2'));
  const rows = [{ ...paper, term_id: 'T2' }, { ...paper, exam_type: 'CAT', can_release: false }, paper];
  const open = new Map([['11', 'OPENER']]);
  assert.equal(teacherPapers(rows, 'T1', open)[0], paper);
  assert.deepEqual(teacherPapers(rows, 'T1', open, true), [paper]);
  assert.equal(teacherPapers(rows, 'T1', open).find(r => r.id === other.id), undefined);
});

test('missing year assignments, no papers and missing calendar have different guidance', () => {
  const prior = { id: 'prior', name: 'Term 3', academic_year_id: '26', academic_year_name: '2026', teaching: ['Computer · Grade 11'] };
  const next = { id: 'new', name: 'Term 1', academic_year_id: '27', academic_year_name: '2027', teaching: [] };
  const hint = teachingHint(next, [prior, next]);
  assert.match(hint.title, /2027/);
  assert.equal(termLabel(hint.other), 'Term 3 · 2026');
  assert.match(teachingHint(prior, [prior]).text, /no papers/);
  assert.match(teachingHint(undefined, []).title, /calendar/);
  assert.equal(new URL(examRosterUrl({ examId: 'old', subjectId: 'computing', gradeId: '11' }), 'https://test.invalid').searchParams.get('exam_id'), 'old');
});

test('subject teachers do not inherit finance access from their login role', () => {
  assert.ok(!collectGrants('SUBJECT_TEACHER', []).includes('expenses.request'));
  assert.ok(collectGrants('CLASS_TEACHER', []).includes('expenses.request'));
});

test('offline batches are never replayed by a second teacher on the same device', async () => {
  const store = new Map();
  globalThis.window = { localStorage: { setItem: (k,v) => store.set(k,v), getItem: k => store.get(k) } };
  try {
    enqueueBatch('teacher-a', { examId: 'paper', payload: {} });
    assert.equal(loadQueue('teacher-b').length, 0);
    assert.equal((await flushQueue('teacher-b')).sent, 0);
    assert.equal(loadQueue('teacher-a').length, 1);
  } finally { delete globalThis.window; }
});

test('stream handover only overrides the same subject, grade and year', () => {
  const streams = ['north','south'].map(id => ({ id, grade_id: '11' }));
  const whole = { ...duty, academic_year_id: '26', subject_teacher_id: 'A' };
  const north = { ...whole, grade_stream_id: 'north', subject_teacher_id: 'B' };
  const unrelated = { ...north, academic_year_id: '27', grade_stream_id: 'south' };
  const rows = [whole, north, unrelated];
  assert.deepEqual(assignedStreams(rows, streams, 'A'), [{ ...whole, grade_stream_id: 'south' }]);
  assert.deepEqual(assignedStreams(rows, streams, 'B'), [north, unrelated]);
  assert.deepEqual(assignedStreams([whole, north], [streams[0]], 'A'), []);
  assert.deepEqual(assignedStreams([whole, north], [streams[0]], 'B'), [{ ...north, grade_stream_id: null }]);
  assert.deepEqual(assignedStreams([whole, { ...whole, subject_teacher_id: 'B' }], streams, 'A'), []);
});
