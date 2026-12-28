// Public, version-pinned learner catalog. Never use a school API or session token here.
export const RELEASE = 'https://skulbase.com/learning-resources/1.0.0-rc.3/';
const MANIFEST_HASH = '403c69b9bef21b38b48420c00b7814d81d075db5723435461ad06ea44ac8b346';
const subjects = ['g10-core-mathematics', 'g10-computer-studies'] as const;

export type Chapter = { title: string; anchor: string; number: number; pages: number };
export type StudyBook = {
    id: typeof subjects[number];
    title: string;
    pages: number;
    chapters: Chapter[];
};

// Discard all download fields. No account, school invoice or device state grants a PDF.
export async function loadCatalog(signal: AbortSignal, sha256: (text: string) => Promise<string>): Promise<StudyBook[]> {
    const url = RELEASE + 'online.json';
    const response = await fetch(url, { signal, credentials: 'omit', redirect: 'error' });
    if (!response.ok || (response.url && response.url !== url)) throw Error('Catalog unavailable');
    const text = await response.text();
    if (text.length > 16000 || await sha256(text) !== MANIFEST_HASH) throw Error('Unverified edition');
    const data = JSON.parse(text);
    return subjects.map((id, index) => {
        const book = data.books[index];
        if (book.id !== id || book.html.path !== id + '.html') throw Error('Unexpected book');
        return {
            id, title: book.title, pages: book.pages,
            chapters: book.chapters.map(({ title, anchor, number, pages }: Chapter) => ({ title, anchor, number, pages })),
        };
    });
}

export function readerURL(book: StudyBook, anchor?: string) {
    if (!subjects.includes(book.id) || (anchor !== undefined && !book.chapters.some(ch => ch.anchor === anchor))) {
        throw Error('Unknown book or chapter');
    }
    return RELEASE + book.id + '.html' + (anchor ? '#' + anchor : '');
}

export function canNavigate(book: StudyBook, url: string) {
    const base = readerURL(book);
    if (url === base || url === base + '#contents' || url === base + '#glossary') return true;
    return book.chapters.some(ch => ['', '-s' + (ch.pages - 1), '-s' + ch.pages]
        .some(suffix => url === base + '#' + ch.anchor + suffix));
}
