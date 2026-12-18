/**
 * offline-marks.ts
 * Google-Docs-style resilience for mark entry.
 *
 * Two things live here, both backed by localStorage so nothing typed is
 * ever lost when the network drops or the tab is closed mid-entry:
 *
 *  1. DRAFTS  — the in-progress rows for an exam (per-paper P1/P2/P3 scores
 *     included). Autosaved as the teacher types and restored on reload, so
 *     entry can continue exactly where it left off whenever the network
 *     comes back.
 *
 *  2. SYNC QUEUE — batches of marks that were confirmed with "Save All" but
 *     could not reach the server (offline / request failed). They wait in the
 *     queue and are flushed automatically once the browser is back online.
 *
 * Everything is namespaced by account, school and exam so multiple exams can be entered
 * side by side without clobbering each other.
 */

const DRAFT_PREFIX = 'skulbase:mark-draft:v1:';
const QUEUE_KEY = 'skulbase:mark-sync-queue:v2:';

/** True only in a browser with a usable localStorage (SSR-safe). */
function hasStorage(): boolean {
    try {
        return typeof window !== 'undefined' && !!window.localStorage;
    } catch {
        return false;
    }
}

/* ── Drafts (in-progress rows) ──────────────────────────── */

export interface MarkDraft<TRow = unknown> {
    examId: string;
    rows: TRow[];
    /** ms epoch of last local save */
    savedAt: number;
}

function draftKey(examId: string): string {
    return `${DRAFT_PREFIX}${examId}`;
}

/**
 * Persist the current rows for an exam. Rows the teacher hasn't touched are
 * fine to include — restoration just replays them. Never throws.
 */
export function saveDraft<TRow>(examId: string, rows: TRow[]): number | null {
    if (!hasStorage() || !examId) return null;
    const savedAt = Date.now();
    try {
        window.localStorage.setItem(draftKey(examId), JSON.stringify({ examId, rows, savedAt }));
        return savedAt;
    } catch (err) {
        // Quota / private-mode failures shouldn't break typing.
        console.warn('[offline-marks] saveDraft failed:', err);
        return null;
    }
}

export function loadDraft<TRow>(examId: string): MarkDraft<TRow> | null {
    if (!hasStorage() || !examId) return null;
    try {
        const raw = window.localStorage.getItem(draftKey(examId));
        if (!raw) return null;
        const parsed = JSON.parse(raw) as MarkDraft<TRow>;
        if (!parsed || !Array.isArray(parsed.rows)) return null;
        return parsed;
    } catch (err) {
        console.warn('[offline-marks] loadDraft failed:', err);
        return null;
    }
}

export function clearDraft(examId: string): void {
    if (!hasStorage() || !examId) return;
    try {
        window.localStorage.removeItem(draftKey(examId));
    } catch (err) {
        console.warn('[offline-marks] clearDraft failed:', err);
    }
}

/* ── Sync queue (confirmed but unsent batches) ──────────── */

export interface QueuedMarkBatch {
    /** Stable id so a batch is only ever sent once. */
    id: string;
    examId: string;
    /** Exact JSON body previously handed to POST /api/school/exam-marks. */
    payload: { exam_id: string; marks: unknown[] };
    queuedAt: number;
    /** Human label for the toast/indicator (e.g. exam or subject name). */
    label?: string;
    /**
     * Why the server refused it, when it did. A refused batch is kept on the
     * device (never silently deleted) until the teacher retries or discards it.
     */
    rejected?: string;
}

export function loadQueue(scope: string): QueuedMarkBatch[] {
    if (!hasStorage()) return [];
    try {
        const raw = window.localStorage.getItem(QUEUE_KEY + scope);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? (parsed as QueuedMarkBatch[]) : [];
    } catch (err) {
        console.warn('[offline-marks] loadQueue failed:', err);
        return [];
    }
}

function writeQueue(scope: string, batches: QueuedMarkBatch[]): void {
    if (!hasStorage()) return;
    try {
        window.localStorage.setItem(QUEUE_KEY + scope, JSON.stringify(batches));
    } catch (err) {
        console.warn('[offline-marks] writeQueue failed:', err);
    }
}

export function enqueueBatch(scope: string, batch: Omit<QueuedMarkBatch, 'id' | 'queuedAt'>): QueuedMarkBatch {
    const full: QueuedMarkBatch = {
        ...batch,
        id: `${batch.examId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
        queuedAt: Date.now(),
    };
    const queue = loadQueue(scope);
    queue.push(full);
    writeQueue(scope, queue);
    return full;
}

export function removeBatch(scope: string, id: string): void {
    writeQueue(scope, loadQueue(scope).filter(b => b.id !== id));
}

/** Batches for this exam still waiting to be sent. */
export function pendingCountForExam(scope: string, examId: string): number {
    return loadQueue(scope).filter(b => b.examId === examId && !b.rejected).length;
}

/** Batches for this exam the server refused, kept for the teacher to retry or discard. */
export function rejectedBatchesForExam(scope: string, examId: string): QueuedMarkBatch[] {
    return loadQueue(scope).filter(b => b.examId === examId && !!b.rejected);
}

/** Puts a refused batch back in line, for the next flush to try again. */
export function retryBatch(scope: string, id: string): void {
    writeQueue(scope, loadQueue(scope).map(b => (b.id === id ? { ...b, rejected: undefined } : b)));
}

export interface FlushResult {
    sent: number;
    remaining: number;
    /** Batches the server refused on this pass (kept, marked rejected). */
    rejected: number;
}

/**
 * Statuses worth retrying later: signed out while offline (401), access
 * still being refreshed (403), a timeout (408) or a rate limit (429).
 */
const RETRYABLE = new Set([401, 403, 408, 429]);

/**
 * Try to POST every queued batch. Each success is removed from the queue;
 * failures stay put for the next attempt. Safe to call repeatedly (e.g. on
 * every `online` event) — nothing is sent twice because sent batches are
 * dropped immediately.
 */
export async function flushQueue(scope: string): Promise<FlushResult> {
    const queue = loadQueue(scope).filter(b => !b.rejected);
    let sent = 0;
    let rejected = 0;

    for (const batch of queue) {
        try {
            const res = await fetch('/api/school/exam-marks', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(batch.payload),
            });
            if (res.ok) {
                removeBatch(scope, batch.id);
                sent += 1;
                continue;
            }
            // The session is not ready yet (it often lags the 'online' event):
            // keep everything and try again on the next pass.
            if (res.status === 401 || res.status === 403) break;
            // Stop the pass rather than skip ahead: a later batch for the same
            // learners must never land before this older one is replayed over it.
            if (RETRYABLE.has(res.status) || res.status >= 500) break;
            // The server refused the marks themselves (a closed exam, a
            // learner no longer in the class). Retrying as-is won't help, but
            // the marks are the teacher's work: keep them, say why.
            const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
            const reason = typeof body?.error === 'string' && body.error ? body.error : `The server refused them (${res.status}).`;
            writeQueue(scope, loadQueue(scope).map(b => (b.id === batch.id ? { ...b, rejected: reason } : b)));
            rejected += 1;
        } catch {
            // Still offline / unreachable — stop early, keep the rest queued.
            break;
        }
    }

    return { sent, remaining: loadQueue(scope).filter(b => !b.rejected).length, rejected };
}

export function isOnline(): boolean {
    if (typeof navigator === 'undefined') return true;
    return navigator.onLine !== false;
}
