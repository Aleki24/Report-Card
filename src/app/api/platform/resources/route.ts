import { createSupabaseAdmin } from '@/lib/supabase-admin';
import { errorResponse } from '@/lib/platform/access';
import { requirePlatformOwner } from '@/lib/platform-owner';
import { libraryResponse, getBooks, catalogue, saveBook } from '@/lib/study-resources-server';

export async function GET(request: Request) {
    try {
        await requirePlatformOwner();
        const db = createSupabaseAdmin();
        const id = new URL(request.url).searchParams.get('id');
        const books = await getBooks(db, null, id);
        return libraryResponse(
            id ? books[0] : { books, catalogue: await catalogue(db), audience: 'Skulbase library' },
        );
    } catch (err) {
        return errorResponse('study resources', err);
    }
}

export async function POST(request: Request) {
    try {
        const editor = await requirePlatformOwner();
        const db = createSupabaseAdmin();
        return libraryResponse(await saveBook(db, editor, await request.json().catch(() => null)));
    } catch (err) {
        return errorResponse('study resources', err);
    }
}
