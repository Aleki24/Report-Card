"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search, School } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { Avatar } from '@/components/Avatar';

export default function SchoolBar({ period }: { period?: string }) {
  const { schoolName, profile, role } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const router = useRouter();
  if (role !== 'ADMIN') return null;
  return (
    <div className="mb-1 flex flex-wrap items-center justify-between gap-3 md:mb-5 md:rounded-2xl md:border md:border-border md:bg-card md:px-5 md:py-3">
      <div className="hidden min-w-0 flex-1 items-center gap-3 md:flex">
        <School className="size-9 shrink-0 rounded-xl bg-blue-600 p-2 text-white" />
        <strong className="truncate text-lg">{schoolName || 'Skulbase'}</strong>
        {period && <span className="shrink-0 border-l border-border pl-3 text-sm text-muted-foreground">{period}</span>}
      </div>
        <form
          onSubmit={e => { e.preventDefault(); if (searchQuery.trim()) router.push(`/dashboard/people?search=${encodeURIComponent(searchQuery.trim())}`); }}
          className="w-full md:w-64 lg:w-80"
          role="search"
        >
          <label className="relative block">
            <span className="sr-only">Find a learner</span>
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input
              type="search"
              placeholder="Find a learner" title="Search by name or admission number"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="input-field input-icon-left w-full"
            />
          </label>
        </form>

      {profile && <div className="hidden md:block"><Avatar firstName={profile.first_name} lastName={profile.last_name} imageUrl={profile.imageUrl} size={36} fontSize={13} background="#155dfc" /></div>}
    </div>
  );
}
