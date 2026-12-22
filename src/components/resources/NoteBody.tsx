'use client';
import { useRef, useState } from 'react';
import { Paperclip, Download, X } from 'lucide-react';
import Image from 'next/image';
import { studyFigure, figureNames, insertFigure } from '@/lib/study-figures';
import {
    noteBlocks,
    textTools,
    formatLines,
    libraryUrl,
    studyFileUrl,
    STUDY_FILE_LIMIT,
    type SubStrand,
    type StudyFile,
} from '@/lib/study-resources';

function content(text: string) {
    return text
        .split(/(\*\*[^*]+\*\*)/g)
        .map((part, i) => (i % 2 ? <strong key={i}>{part.slice(2, -2)}</strong> : part));
}

export function NoteBody({ body, font = 18 }: { body: string; font?: number }) {
    return (
        <div className="space-y-4 font-normal leading-[1.8] [overflow-wrap:anywhere]" style={{ fontSize: font }}>
            {noteBlocks(body).map(({ kind, text, marker }, i) => {
                const art = kind === 'subheading' ? studyFigure(text) : null;
                if (art)
                    return (
                        <figure key={i} className="mx-auto max-w-[600px] space-y-2">
                            <Image
                                unoptimized
                                src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(art.svg)}
                                width={600}
                                height={art.height}
                                alt={art.description}
                                className="h-auto w-full"
                            />
                            <figcaption className="text-center text-sm font-semibold text-muted-foreground">
                                {text}
                            </figcaption>
                        </figure>
                    );
                if (kind === 'code')
                    return (
                        <pre
                            key={i}
                            className="whitespace-pre-wrap rounded-xl bg-slate-950 p-4 text-[.9em] leading-relaxed text-sky-100"
                        >
                            <code>{text}</code>
                        </pre>
                    );
                if (kind === 'heading')
                    return (
                        <h2 key={i} className="pt-3 text-[1.25em] font-bold leading-snug">
                            {content(text)}
                        </h2>
                    );
                if (kind === 'subheading')
                    return (
                        <h3 key={i} className="pt-1 text-[1.08em] font-semibold text-primary">
                            {content(text)}
                        </h3>
                    );
                if (kind === 'key')
                    return (
                        <blockquote
                            key={i}
                            className="rounded-r-xl border-l-4 border-primary bg-primary/5 p-4 font-medium"
                        >
                            <span className="mb-1 block text-xs font-bold uppercase tracking-widest text-primary">
                                Key point
                            </span>
                            {content(text)}
                        </blockquote>
                    );
                if (marker)
                    return (
                        <div key={i} className="flex gap-3 pl-2">
                            <span className="font-semibold text-primary">{marker}</span>
                            <p>{content(text)}</p>
                        </div>
                    );
                return (
                    <p key={i} className="whitespace-pre-wrap">
                        {content(text)}
                    </p>
                );
            })}
        </div>
    );
}

export function StudyDownloads({
    files,
    owner,
    book,
    remove,
}: {
    files: StudyFile[];
    owner: boolean;
    book: string;
    remove?: (id: string) => void;
}) {
    if (!files.length) return null;
    return (
        <div className="space-y-2">
            <h3 className="text-sm font-bold">Attachments</h3>
            {files.map((f) => (
                <div
                    className="flex items-center gap-3 rounded-xl border border-border bg-muted/40 p-3"
                    key={f.id}
                >
                    <a
                        className="flex min-w-0 flex-1 items-center gap-3 text-sm font-semibold text-primary"
                        href={studyFileUrl(owner, book, f)}
                        download={f.name}
                    >
                        <Download className="shrink-0" size={18} />
                        <span className="min-w-0 [overflow-wrap:anywhere]">
                            {f.name}
                            <span className="block text-xs font-normal text-muted-foreground">
                                {f.extension.toUpperCase()} · {Math.ceil(f.size / 1024)} KB
                            </span>
                        </span>
                    </a>
                    {remove && (
                        <button
                            className="p-2 text-destructive"
                            aria-label={'Remove ' + f.name}
                            onClick={() => {
                                if (window.confirm('Remove this attachment from the notes?')) remove(f.id);
                            }}
                        >
                            <X size={17} />
                        </button>
                    )}
                </div>
            ))}
        </div>
    );
}

export function NoteComposer({
    item,
    book,
    write,
    label,
    wait,
    warn,
}: {
    item: SubStrand;
    book: string;
    write: (change: Partial<SubStrand>) => void;
    label: string;
    wait: (busy: boolean) => void;
    warn: (error: string) => void;
}) {
    const area = useRef<HTMLTextAreaElement>(null);
    const file = useRef<HTMLInputElement>(null);
    const [preview, show] = useState(false);
    const [uploading, status] = useState(false);
    const files = item.files ?? [];
    async function attach(picked: File) {
        if (picked.size > STUDY_FILE_LIMIT) {
            warn('Choose a file up to 3 MB.');
            return;
        }
        status(true);
        wait(true);
        try {
            const form = new FormData();
            form.append('file', picked);
            const res = await fetch(libraryUrl(true) + '/files?book=' + book, { method: 'POST', body: form });
            const json = await res.json();
            if (!res.ok || !json.data?.id) throw Error(json.error || 'Could not attach this file.');
            write({ files: [...files, json.data] });
        } catch (e) {
            warn(e instanceof Error ? e.message : 'Upload failed. Please try again.');
        } finally {
            status(false);
            wait(false);
        }
    }

    function illustrate(name: string) {
        const result = insertFigure(item.body, area.current?.selectionEnd ?? item.body.length, name);
        if (!result) {
            warn('Make room for the figure by shortening this section.');
            return;
        }
        write({ body: result.body });

        requestAnimationFrame(() => {
            area.current?.focus();
            area.current?.setSelectionRange(result.cursor, result.cursor);
        });
    }
    function format(prefix: string) {
        const input = area.current;
        if (!input) return;
        const { body, cursor } = formatLines(item.body, input.selectionStart, input.selectionEnd, prefix);
        write({ body });
        requestAnimationFrame(() => {
            input.focus();
            input.setSelectionRange(cursor, cursor);
        });
    }
    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold">{label}</span>
                <button className="btn-secondary" aria-pressed={preview} onClick={() => show(!preview)}>
                    {preview ? 'Edit text' : 'Reader preview'}
                </button>
            </div>
            {preview ? (
                <article className="space-y-4 rounded-xl border border-border bg-background p-5">
                    <h2 className="text-2xl font-bold [overflow-wrap:anywhere]">{item.title}</h2>
                    <NoteBody body={item.body || 'Add notes to see them here.'} />
                </article>
            ) : (
                <>
                    <div className="flex flex-wrap gap-1 rounded-xl bg-muted p-1">
                        <select
                            className="max-w-full rounded-lg bg-card p-2 text-sm font-medium"
                            value=""
                            aria-label="Insert a figure after this line"
                            onChange={(e) => illustrate(e.target.value)}
                        >
                            <option value="" disabled>
                                Insert figure
                            </option>
                            {figureNames.map((name) => (
                                <option key={name} value={name}>
                                    {name}
                                </option>
                            ))}
                        </select>
                        {Object.entries(textTools).map(([label, prefix]) => (
                            <button
                                className="rounded-lg px-2.5 py-2 text-sm font-medium hover:bg-card"
                                key={label}
                                onClick={() => format(prefix)}
                            >
                                {label}
                            </button>
                        ))}
                        <button
                            className="rounded-lg px-2.5 py-2 text-sm font-medium hover:bg-card"
                            onClick={() => format('')}
                        >
                            Plain text
                        </button>
                    </div>
                    <textarea
                        ref={area}
                        aria-label={label}
                        className="min-h-44 w-full rounded-xl border border-border bg-background px-3 py-2 text-base leading-7 outline-none focus:ring-2 focus:ring-primary/50"
                        rows={7}
                        maxLength={40000}
                        value={item.body}
                        onChange={(e) => write({ body: e.target.value })}
                        placeholder="Write or paste your notes here…"
                    />
                    <p className="text-sm text-muted-foreground">
                        Select lines to format them. Use **bold** for emphasis.
                    </p>
                </>
            )}
            <StudyDownloads
                owner
                book={book}
                files={files}
                remove={preview ? undefined : (id) => write({ files: files.filter((f) => f.id !== id) })}
            />
            {!preview && files.length < 5 && (
                <div className="flex flex-wrap items-center gap-3">
                    <input
                        type="file"
                        hidden
                        ref={file}
                        accept="image/jpeg,image/png,application/pdf"
                        onChange={(e) => {
                            const picked = e.target.files?.[0];
                            e.target.value = '';
                            if (picked) void attach(picked);
                        }}
                    />
                    <button className="btn-secondary" onClick={() => file.current?.click()}>
                        <Paperclip size={16} />
                        {uploading ? 'Attaching…' : 'Attach file'}
                    </button>
                    <span className="text-xs text-muted-foreground">
                        PDF, JPG or PNG · 3 MB each · {files.length}/5
                    </span>
                </div>
            )}
        </div>
    );
}
