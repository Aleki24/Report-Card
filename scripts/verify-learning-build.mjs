// Check only generated public pages and immutable files. No API or school requests.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { learnerBooks } from '../src/lib/learner-release.mjs';

const books = learnerBooks();
assert.deepEqual(books.map(b => [b.chapters.length, b.pages]), [[14, 155], [17, 178]]);
const html = path => readFileSync('.next/server/' + path + '.html', 'utf8');
const catalog = html('pages/learning-resources');
assert(html('app/index').includes('href="/learning-resources"'));
assert(catalog.includes('Subject teacher review is pending'));
assert(catalog.includes('not official or approved by KICD or KNEC'));
assert.equal(catalog.split('SUPPLEMENTAL PREVIEW').length - 1, 2);
for (const route of ['learning-resources', 'exams', 'teacher-tools']) {
  const page = html('pages/' + route);
  assert(page.includes('href="/' + route + '"'));
  assert(!/href="\/(login|checkout|signup|api\/)|<form\b/i.test(page));
  if (route !== 'learning-resources') assert(page.includes('There are no public'));
}
for (const book of books) {
  const base = '/learning-resources/1.0.0-rc.3/' + book.id;
  const reader = readFileSync('public' + base + '.html', 'utf8');
  assert(catalog.includes('href="' + base + '.html"'));
  assert(!catalog.includes('.pdf') && catalog.includes('Download PDF · Premium'));
  for (const { anchor } of book.chapters) {
    assert(catalog.includes('href="' + base + '.html#' + anchor + '"'));
    assert(reader.includes('id="' + anchor + '"'));
  }
}
console.log('Verified homepage, supplemental catalog, 31 chapter targets, both readers and Premium controls, exams and teacher tools');
