// Check only generated public pages and immutable files. No API or school requests.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { learnerBooks } from '../src/lib/learner-release.mjs';

const books = learnerBooks();
assert.deepEqual(books.map(b => [b.chapters.length, b.pages]), [[14, 241], [17, 283]]);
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
  const base = '/learning-resources/1.0.0-rc.5.2/' + book.id;
  const reader = readFileSync('public' + base + '.html', 'utf8');
  const route = '/learning-resources/read/' + book.id;
  assert(catalog.includes('href="' + route + '"'));
  assert(html('pages/learning-resources/read/' + book.id).includes(base + '.html'));
  assert(!catalog.includes('.pdf') && catalog.includes('PDF downloads currently unavailable'));
  for (const { anchor } of book.chapters) {
    assert(catalog.includes('href="' + route + '#' + anchor + '"'));
    assert(reader.includes('id="' + anchor + '"'));
  }
}
for (const prefix of ['dashboard','student','parent']) {
  const routes=JSON.parse(readFileSync('.next/prerender-manifest.json','utf8')).routes;
  assert(Object.hasOwn(routes,'/'+prefix+'/learning-resources'));
  for (const book of books) assert(Object.hasOwn(routes,'/'+prefix+'/learning-resources/read/'+book.id));
}
console.log('Verified homepage, supplemental catalog, 31 chapter targets, both readers and Premium controls, exams and teacher tools');
