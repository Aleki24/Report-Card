// Build-only. The pinned public manifest authenticates each filename, size and digest.
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const version = '1.0.0-rc.5.1';
const manifestHash = 'fdae41493d2f8fbc861eabda78309ad241496bb2acae2a287c3f855868086294';
const digest = data => createHash('sha256').update(data).digest('hex');

function check(ok, name) {
  if (!ok) throw new Error('Invalid public learning release: ' + name);
}

export function learnerBooks(root = 'public/learning-resources') {
  const stat = lstatSync(root, { throwIfNoEntry: false });
  if (!stat) return [];
  check(stat.isDirectory(), root);
  const versions = readdirSync(root);
  if (!versions.length) return [];
  check(versions.length === 1 && versions[0] === version, root);
  const dir = join(root, version);
  check(lstatSync(dir).isDirectory() && readdirSync(dir).length === 3, dir);

  function read(name, hash) {
    const path = join(dir, name);
    check(lstatSync(path).isFile(), name);
    const data = readFileSync(path);
    check(digest(data) === hash, name);
    return data;
  }

  const manifest = JSON.parse(read('online.json', manifestHash).toString('utf8'));
  check(manifest.version === version && manifest.access === 'free', version);
  return manifest.books.map(({ id, title, pages, chapters, html }) => {
    for (const asset of [html]) {
      check(read(asset.path, asset.sha256).length === asset.bytes, asset.path);
    }
    return { id, title, pages,
      chapters: chapters.map(({ anchor, title }) => ({ anchor, title })) };
  });
}
