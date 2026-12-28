import { learnerBooks } from '@/lib/learner-release.mjs';
import { ResourceShell } from '@/components/landing/ResourceShell';
import BookCatalog from '@/components/resources/BookCatalog';
import type { Book } from '@/components/resources/BookReader';

export async function getStaticProps() { return { props: { books: learnerBooks() } }; }
export default function Library({ books }: { books: Book[] }) {
  return <ResourceShell title="Books"><BookCatalog books={books}/></ResourceShell>;
}
