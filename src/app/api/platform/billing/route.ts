import { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/platform/access';
import { requirePlatformOwner } from '@/lib/platform-owner';
import { allSchoolsBilling, loadPaymentInstructions } from '@/lib/school-billing-server';

export const runtime = 'nodejs';

/** GET — every approved school's subscription and invoices, and where schools pay: the platform owner only. */
export async function GET(request: Request) {
    try {
        await requirePlatformOwner();
        const headers = { 'Cache-Control': 'private, no-store' };
        if (new URL(request.url).searchParams.has('access')) return NextResponse.json({ data: true }, { headers });
        const [schools, instructions] = await Promise.all([allSchoolsBilling(), loadPaymentInstructions()]);
        return NextResponse.json({ data: { schools, instructions } }, { headers });
    } catch (err) {
        return errorResponse('platform billing', err);
    }
}
