import { createSupabaseAdmin } from '@/lib/supabase-admin';
import { errorResponse } from '@/lib/platform/access';
import { libraryResponse, getBooks, reader, recordReading } from '@/lib/study-resources-server';

export async function GET(request: Request) {
    try {
        const db = createSupabaseAdmin();
        const id = new URL(request.url).searchParams.get('id');
        const current = await reader(db);
        const books = await getBooks(db, current, id);
        return libraryResponse(id ? books[0] : { books, audience: current.audience });
    } catch (err) {
        return errorResponse('study resources', err);
    }
}

export async function POST(request: Request) {
    try {
        const db = createSupabaseAdmin();
        return libraryResponse(await recordReading(db, await reader(db), await request.json().catch(() => null)));
    } catch (err) {
        return errorResponse('study resources', err);
    }
}
