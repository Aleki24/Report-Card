import { createSupabaseAdmin } from '@/lib/supabase-admin';
import { errorResponse } from '@/lib/platform/access';
import { libraryResponse, getBooks, reader, recordReading } from '@/lib/study-resources-server';

export async function GET(request: Request) {
    try {
        const db = createSupabaseAdmin();
        const params = new URL(request.url).searchParams;
        const id = params.get('id');
        const current = await reader(db);
        const books = await getBooks(db, current, id, params.get('outline') === '1');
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
