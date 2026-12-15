import { NextResponse } from 'next/server';
import { createClerkClient } from '@clerk/nextjs/server';
import { z } from 'zod';
import { requirePlatformOwner } from '@/lib/platform-owner';
import { HttpError, errorResponse } from '@/lib/platform/access';
import { createSupabaseAdmin } from '@/lib/supabase-admin';
import { isPlaceholderEmail } from '@/lib/placeholder-email';
import { OWNER_PAGE_SIZE, type Member } from '@/lib/owner-directory';

export const runtime = 'nodejs';
const params = z.object({
    school: z.string().uuid(), page: z.coerce.number().int().min(0).max(100000).default(0),
    q: z.string().trim().max(100).default(''),
});

export async function GET(request: Request) {
    try {
        await requirePlatformOwner();
        const parsed = params.safeParse(Object.fromEntries(new URL(request.url).searchParams));
        if (!parsed.success) throw new HttpError(400, 'Choose a school and a valid page.');
        const { school, page, q } = parsed.data;
        const db = createSupabaseAdmin();
        const approved = await db.from('schools').select('id').eq('approval_status','APPROVED').eq('id',school).maybeSingle();
        if (approved.error) throw approved.error;
        if (!approved.data) throw new HttpError(404, 'School not found.');
        const start = page * OWNER_PAGE_SIZE;
        let query = db.from('users').select('id,first_name,last_name,email,role,is_active',{count:'exact'}).eq('school_id',school);
        // Each word must occur in a name or address. Keep PostgREST control characters out of the filter.
        for (const word of q.split(/\s+/).filter(Boolean)) {
            const safe = word.replace(/[^\p{L}\p{N}@.+'-]/gu,'');
            if (!safe) throw new HttpError(400, 'Enter a name or email.');
            query = query.or(['first_name','last_name','email'].map(k=>k+'.ilike.*'+safe+'*').join(','));
        }
        const {data, count, error} = await query.order('first_name').order('last_name').order('id').range(start,start+OWNER_PAGE_SIZE-1);
        if (error) throw error;
        const rows = data ?? [];
        const ids = rows.map(r=>r.id as string).filter(id=>id.startsWith('user_'));
        const history = new Map<string, Member['lastLogin']>();
        if (ids.length) {
            try {
                const clerk = createClerkClient({secretKey:process.env.CLERK_SECRET_KEY});
                const users = await clerk.users.getUserList({userId:ids, limit:OWNER_PAGE_SIZE});
                for (const u of users.data) history.set(u.id, u.lastSignInAt ?? 'never');
            } catch {
                for (const id of ids) history.set(id,'unavailable');
            }
        }
        const members: Member[] = rows.map(r=>({
            name: [r.first_name,r.last_name].filter(Boolean).join(' ').trim() || 'Name missing',
            email: r.email && !isPlaceholderEmail(r.email) ? r.email : null,
            role:r.role ?? 'PENDING',active:r.is_active !== false,
            lastLogin:history.get(r.id) ?? 'unlinked',
        }));
        return NextResponse.json({data:{members,total:count ?? 0}}, {headers:{'Cache-Control':'private, no-store'}});
    } catch (err) {
        return errorResponse('school account directory',err);
    }
}
