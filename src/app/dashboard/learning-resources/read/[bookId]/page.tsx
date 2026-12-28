import { learnerBooks } from '@/lib/learner-release.mjs';
import { SignedInBookReader } from '@/components/resources/SignedInBooks';
import { notFound } from 'next/navigation';
export const dynamic = 'force-static';
export const dynamicParams = false;
export function generateStaticParams() { return learnerBooks().map((b: {id:string})=>({bookId:b.id})); }
export default async function Reader({params}:{params:Promise<{bookId:string}>}) {
 const {bookId}=await params;const book=learnerBooks().find((b:{id:string})=>b.id===bookId);
 if(!book)notFound();return <SignedInBookReader book={book}/>;
}
