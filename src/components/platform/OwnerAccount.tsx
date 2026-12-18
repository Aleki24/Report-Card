'use client';

import { useRef } from 'react';
import { useClerk, useUser } from '@clerk/nextjs';
import Link from 'next/link';
import { ChevronDown, LogOut, ShieldCheck, X } from 'lucide-react';
import { Avatar } from '@/components/Avatar';
import { ThemeSwitch } from '@/components/layout/sidebar/AccountControls';

/** Show only the current session's identity, even on an access-denied page. */
export function OwnerAccount() {
  const { user } = useUser();
  const clerk = useClerk();
  const dialog = useRef<HTMLDialogElement>(null);
  if (!user) return <Link className="text-sm font-semibold text-primary" href="/login">Sign in</Link>;

  const email = user.primaryEmailAddress?.emailAddress;
  const name = user.fullName?.trim() || user.username || email || 'My account';
  const google = user.externalAccounts.some(account =>
    account.provider === 'google' && account.verification?.status === 'verified');
  const methods = [google && 'Google', user.passwordEnabled && 'Password'].filter(Boolean);
  const avatar = (size: number) => <Avatar size={size} background="var(--color-primary)"
    imageUrl={user.hasImage ? user.imageUrl : null} firstName={user.firstName || name}
    lastName={user.lastName || undefined} />;

  return (
    <>
      <button type="button" aria-label="My account" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}
        className="flex min-h-11 min-w-0 items-center gap-2 rounded-full border border-border p-1 pr-3 hover:bg-muted">
        {avatar(34)}
        <span className="hidden max-w-48 truncate text-sm font-semibold sm:block">{name}</span>
        <ChevronDown aria-hidden className="size-4 text-muted-foreground" />
      </button>
      <dialog ref={dialog} aria-labelledby="owner-account-heading"
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl border border-border bg-card p-5 text-foreground shadow-xl backdrop:bg-slate-950/40">
        <div className="flex items-center justify-between">
          <h2 id="owner-account-heading" className="text-lg font-bold">My account</h2>
          <button type="button" aria-label="Close account" onClick={() => dialog.current?.close()}
            className="grid size-10 place-items-center rounded-full hover:bg-muted"><X className="size-5" /></button>
        </div>
        <div className="my-4 flex items-center gap-3">
          {avatar(46)}
          <div className="min-w-0 text-sm [overflow-wrap:anywhere]">
            <p className="font-semibold">{name}</p>
            {email && email !== name && <p className="text-muted-foreground">{email}</p>}
          </div>
        </div>
        <ThemeSwitch />
        <button type="button" onClick={() => {
          dialog.current?.close();
          clerk.openUserProfile();
        }} className="mt-4 flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm hover:bg-muted">
          <ShieldCheck className="size-5 text-primary" aria-hidden />
          <span className="font-semibold">Profile and security
            {methods.length > 0 && <span className="block text-xs font-normal text-muted-foreground">{methods.join(' · ')}</span>}
          </span>
        </button>
        <Link href="/logout" onClick={() => dialog.current?.close()}
          className="mt-1 flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm font-semibold text-destructive hover:bg-destructive/10">
          <LogOut className="size-5" aria-hidden /> Sign out
        </Link>
      </dialog>
    </>
  );
}
