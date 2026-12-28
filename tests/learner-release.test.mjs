import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { learnerBooks } from '../src/lib/learner-release.mjs';

function temporaryRoot(t) {
  const dir = mkdtempSync(join(tmpdir(), 'grade10-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, 'books');
}

test('unpublished checkout has no cards, partial or unrelated releases are rejected', t => {
  const root = temporaryRoot(t);
  assert.deepEqual(learnerBooks(root), []);
  mkdirSync(root);
  assert.deepEqual(learnerBooks(root), []);
  mkdirSync(join(root, '1.0.0-rc.5.2'));
  assert.throws(() => learnerBooks(root));
  mkdirSync(join(root, 'draft'));
  assert.throws(() => learnerBooks(root));
});

test('only the complete pinned public release is accepted', t => {
  const source = 'public/learning-resources';
  const books = learnerBooks();
  if (!existsSync(source) || !books.length) {
    assert.deepEqual(books, []);
    return;
  }
  assert.deepEqual(books.map(b => [b.chapters.length, b.pages]), [[14, 241], [17, 283]]);
  for (const name of ['online.json', 'manifest.json', 'g10-core-mathematics.html', 'g10-computer-studies.pdf', 'extra.txt']) {
    const root = temporaryRoot(t);
    cpSync(source, root, { recursive: true });
    writeFileSync(join(root, '1.0.0-rc.5.2', name), 'unexpected');
    assert.throws(() => learnerBooks(root));
  }
});
