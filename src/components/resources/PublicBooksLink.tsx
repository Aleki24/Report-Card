import Link from 'next/link';
import { BookOpen, ChevronRight } from 'lucide-react';

/** Shared entry to the public catalog, separate from school-granted study notes. */
export function PublicBooksLink({href = "/dashboard/learning-resources"}: {href?: string}) {
    return (
        <Link href={href} prefetch={false}
            className="flex items-center gap-4 rounded-2xl border border-blue-200 bg-blue-50 p-4 text-left text-blue-950 transition-colors hover:bg-blue-100 focus-visible:ring-2 focus-visible:ring-blue-700 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-50 dark:hover:bg-blue-900">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-blue-700 text-white">
                <BookOpen size={23} aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
                <span className="block text-xs font-bold uppercase tracking-wider">Grade 10 · Free online</span>
                <span className="mt-1 block text-lg font-bold">Learning resources</span>
                <span className="block text-sm">Read Core Mathematics and Computer Studies</span>
            </span>
            <ChevronRight size={20} aria-hidden className="shrink-0" />
        </Link>
    );
}
