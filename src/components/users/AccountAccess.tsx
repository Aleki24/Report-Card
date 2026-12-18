"use client";

import React, { useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { accessAction, memberIdentity } from '@/lib/account-access';
import type { UserRow } from '@/hooks/useUsersPage';

export function AccountAccess({ user, onUpdated }: { user: UserRow; onUpdated: () => void }) {
  const { profile } = useAuth();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  if (profile?.role !== 'ADMIN' || profile.id === user.id) return null;
  const { action, label, status, info, payload } = accessAction(user);
  const change = async () => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const res = await fetch('/api/admin/update-user', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setMessage(body?.error || 'Refresh Users to check access and try again.');
        return;
      }
      setMessage(action === 'cancel' ? 'Unused invite codes cancelled.' : action === 'restore' ? 'Access restored.' : 'School access stopped. Review classes and duties for handover.');
      onUpdated();
    } catch {
      setMessage('Connection lost. Refresh Users to check the access status.');
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };
  return (
    <section aria-label="School access" className="rounded-xl border border-border bg-muted/30 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">School access · {status}</p>
          <p className="break-all text-xs text-muted-foreground">{memberIdentity(user)}</p>
        </div>
        {!confirming && <button type="button" className="btn-secondary text-xs" onClick={() => { setMessage(''); setConfirming(true); }}>{label}</button>}
      </div>
      {confirming && <div className="mt-3 space-y-2 border-t border-border pt-3">
        <p className="font-medium">{label} for {user.first_name} {user.last_name}?</p>
        <p className="text-muted-foreground">{info} Any unsaved edits will be discarded.</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-secondary" disabled={busy} onClick={() => setConfirming(false)}>Go back</button>
          <button type="button" className="btn-primary" disabled={busy} onClick={() => void change()}>{busy ? 'Updating…' : label}</button>
        </div>
      </div>}
      {message && <p role="status" className="mt-2">{message}</p>}
    </section>
  );
}
