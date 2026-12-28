import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { RELEASE, canNavigate, loadCatalog, readerURL } from '../lib/learningCatalog.ts';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const publicPath = '../../public/learning-resources/1.0.0-rc.5.1/';
const manifest = read(publicPath + 'online.json');
const digest = async text => createHash('sha256').update(text).digest('hex');
const url = RELEASE + 'online.json';

test('anonymous catalog, no account or download fields, all live book anchors allowed', async t => {
    const signal = new AbortController().signal;
    t.mock.method(globalThis, 'fetch', async (target, options) => {
        assert.equal(target, 'https://skulbase.com/learning-resources/1.0.0-rc.5.1/online.json');
        assert.deepEqual(options, { credentials: 'omit', signal, redirect: 'error' });
        return { ok: true, url, text: async () => manifest };
    });
    const books = await loadCatalog(signal, digest);
    assert.deepEqual(books.map(b => [b.chapters.length, b.pages]), [[14, 241], [17, 283]]);
    assert.doesNotMatch(JSON.stringify(books), /pdf|premium|entitlement/i);
    for (const book of books) {
        const html = read(publicPath + book.id + '.html');
        for (const ch of book.chapters) {
            assert(html.includes('id="' + ch.anchor + '"'));
            assert(canNavigate(book, readerURL(book, ch.anchor)));
        }
        for (const [, hash] of html.matchAll(/href="(#[^"]+)"/g)) {
            assert(canNavigate(book, readerURL(book) + hash), hash);
        }
        for (const bad of ['https://skulbase.com.evil.test/', 'http://skulbase.com/', 'javascript:alert(1)',
            'file:///tmp', 'intent://example', 'https://skulbase.com/api/school/resources',
            readerURL(book) + '?redirect=x', readerURL(book) + '#unknown', RELEASE + book.id + '.pdf']) {
            assert.equal(canNavigate(book, bad), false, bad);
        }
        assert.throws(() => readerURL(book, '../other'));
        assert.throws(() => readerURL({ ...book, id: '../../api' }));
    }
});

test('offline, bad status, changed bytes and cross-origin responses fail closed', async t => {
    const signal = new AbortController().signal;
    const mock = t.mock.method(globalThis, 'fetch', async () => { throw Error('offline'); });
    await assert.rejects(loadCatalog(signal, digest), /offline/);
    for (const result of [{ ok: false }, { url: 'https://example.com/' }, { text: async () => manifest + ' ' }]) {
        mock.mock.mockImplementation(async () => ({ ok: true, url, text: async () => manifest, ...result }));
        await assert.rejects(loadCatalog(signal, digest));
    }
});

test('route is public, reachable before school setup, checks Premium only on download', () => {
    const stack = read('../app/_layout.tsx').split('function RootStack')[1].split('function RoleGate')[0];
    assert(stack.indexOf('name="learning-resources"') > stack.lastIndexOf('</Stack.Protected>'));
    for (const file of ['app/(auth)/sign-in.tsx', 'components/nav.tsx', 'components/account/AccountActions.tsx']) {
        assert.match(read('../' + file), /['"]\/learning-resources['"]/);
    }
    assert.match(read('../components/Onboarding.tsx'), /<LearningResources onClose=/);
    const screen = read('../components/LearningResources.tsx');
    assert.match(screen, /Download PDF · Premium/);
    assert.match(screen, /await getToken/);
    assert.match(screen, /javaScriptEnabled=\{false\}/);
    assert.doesNotMatch(screen, /useApi|useCurrentUser|isPremium|WebViewMessage|school_id/);
});
