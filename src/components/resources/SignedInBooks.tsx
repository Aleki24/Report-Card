'use client';
import { useAuth } from '@/components/AuthProvider';
import { OwnerAccount } from '@/components/platform/OwnerAccount';
import BookCatalog from './BookCatalog';
import BookReader, { type Book } from './BookReader';

export function libraryPath(role: string | null) {
  return role === 'STUDENT' ? '/student/learning-resources' : role === 'PARENT' ? '/parent/learning-resources' : '/dashboard/learning-resources';
}
const heading = (role: string | null) => role==='STUDENT'?'My learner library':role==='PARENT'?'My parent library':role==='CLASS_TEACHER'||role==='SUBJECT_TEACHER'?'My teacher library':role==='ADMIN'?'My school resource library':'My learning library';
export function SignedInLibrary({books}:{books:Book[]}) {
  const {role}=useAuth();
  return <div className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 sm:py-8"><BookCatalog books={books} signedIn libraryHref={libraryPath(role)} roleLabel={heading(role)}/></div>;
}
export function SignedInBookReader({book}:{book:Book}) {
  const {role}=useAuth();
  return <BookReader book={book} libraryHref={libraryPath(role)} accountLabel={heading(role)} accountControl={<OwnerAccount/>}/>;
}
