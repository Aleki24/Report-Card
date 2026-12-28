import { learningEntitlement, readLearningPdf } from '@/lib/learning-access';
import { auth } from '@clerk/nextjs/server';
import { learningPdf } from '@/lib/learning-pdf';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, context: { params: Promise<{ bookId: string }> }) {
  const { bookId } = await context.params;
  return learningPdf(bookId, {
    identity: async () => (await auth()).userId,
    // Keep the route closed until private delivery and entitlement checks pass in production.
    ...(process.env.LEARNING_PDF_DELIVERY === 'verified'
      ? { entitlement: learningEntitlement, readPrivate: readLearningPdf } : {}),
  });
}
