import Head from 'next/head';
import BookReader, { type Book } from '@/components/resources/BookReader';
import { learnerBooks } from '@/lib/learner-release.mjs';
import type { GetStaticPaths, GetStaticProps } from 'next';
export const getStaticPaths: GetStaticPaths = async () => ({
 paths: learnerBooks().map((book: Book) => ({ params: { bookId: book.id } })), fallback: false,
});
export const getStaticProps: GetStaticProps = async ({ params }) => {
 const book=learnerBooks().find((b: Book)=>b.id===params?.bookId);
 return book ? { props:{book} } : { notFound:true };
};
export default function ReaderPage({book}:{book:Book}) {
 return <><Head><title>{book.title} · Skulbase Reader</title><meta name="description" content={'Read the Grade 10 '+book.title+' learner book for free.'}/></Head><BookReader book={book}/></>;
}
