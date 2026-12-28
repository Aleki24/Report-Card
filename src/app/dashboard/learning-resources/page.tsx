import { learnerBooks } from '@/lib/learner-release.mjs';
import { SignedInLibrary } from '@/components/resources/SignedInBooks';
export const dynamic = 'force-static';
export default function LearningLibrary() { return <SignedInLibrary books={learnerBooks()}/>; }
