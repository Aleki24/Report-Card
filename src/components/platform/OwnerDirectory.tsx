'use client';

import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { jsonBody, requestJson } from '@/lib/api-error-message';
import { directoryUrl, loginLabel, OWNER_PAGE_SIZE, type Directory } from '@/lib/owner-directory';
import { BILLING_OWNER_EMAIL, PLATFORM_BILLING_URL, roleName, type PlatformSchoolBilling } from '@/lib/school-billing';

export function OwnerVerification({onVerified}: {onVerified: () => void}) {
    const [sent,setSent] = useState(false);
    const [busy,setBusy] = useState(false);
    const [code,setCode] = useState('');
    const [error,setError] = useState('');
    async function submit(verify: boolean) {
        setBusy(true);
        setError('');
        try {
            await requestJson(PLATFORM_BILLING_URL+'/verify',jsonBody('POST',verify ? {action:'verify',code} : {action:'send'}));
            if (verify) onVerified();
            else { setSent(true); setCode(''); }
        } catch (err) { setError(err instanceof Error ? err.message : 'Verification failed.'); }
        finally { setBusy(false); }
    }
    return <section className="mx-auto mt-6 max-w-md space-y-5 rounded-2xl border border-border bg-card p-6 text-center shadow-sm sm:mt-16 sm:p-8">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary"><ShieldCheck className="size-7" aria-hidden /></span>
        <div className="space-y-2">
            <h1 className="text-2xl font-bold">Verify your owner email</h1>
            <p className="text-sm leading-6 text-muted-foreground">{sent ? 'Enter the 8-digit code we sent to' : 'We’ll send a sign-in code to'}
                <strong className="block break-all font-semibold text-foreground">{BILLING_OWNER_EMAIL}</strong>
            </p>
        </div>
        {sent && <form className="space-y-3" onSubmit={e=>{e.preventDefault(); if (!busy && code.length===8) void submit(true);}}>
            <input className="input-field w-full text-center tracking-widest" aria-label="Email code" autoFocus placeholder="8-digit code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,8))} />
            <p className="text-xs text-muted-foreground">Expires in 10 minutes. Enter it only here.</p>
            <Button className="h-11 w-full" type="submit" disabled={busy || code.length!==8}>Open dashboard</Button>
        </form>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button className="h-11 w-full" variant={sent?'outline':'default'} disabled={busy} onClick={()=>void submit(false)}>{sent?'Send a new code':'Send email code'}</Button>
    </section>;
}

export function DirectoryPanel({school,close}: {school:PlatformSchoolBilling; close:()=>void}) {
    const [search,setSearch] = useState('');
    const [page,setPage] = useState(0);
    const [attempt,setAttempt] = useState(0);
    const [result,setResult] = useState<{key:string;data?:Directory;error?:string}>();
    const url = directoryUrl(school.schoolId,page,search);
    const key = url + ':' + attempt;
    useEffect(()=>{
        const controller = new AbortController();
        const timer = setTimeout(()=>{
            requestJson<{data:Directory}>(url,{cache:'no-store',signal:controller.signal})
                .then(({data})=>{if(!controller.signal.aborted) setResult({key,data});})
                .catch(err=>{if(!controller.signal.aborted) setResult({key,error:err.message});});
        },search ? 300 : 0);
        return ()=>{clearTimeout(timer); controller.abort();};
    },[url,key,search]);
    const current = result?.key === key ? result : undefined;
    const data = current?.data;
    return <section className="min-w-0 space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
        <button type="button" className="text-sm font-semibold text-primary" onClick={close}>← Back to schools</button>
        <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="break-words text-xl font-bold">{school.schoolName}</h2>
            <input type="search" aria-label="Search users" placeholder="Search by name or email" maxLength={100} value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}} className="input-field w-full sm:max-w-xs"/>
        </div>
        {current?.error ? <div role="alert">{current.error} <Button onClick={()=>setAttempt(n=>n+1)}>Retry</Button></div> : !data ? <p role="status">Loading users…</p> : <>
            <p className="text-sm text-muted-foreground">{data.total} accounts · Last sign-in shown in Nairobi time</p>
            <div className="hidden grid-cols-[1.5fr_1fr_1fr] gap-4 rounded-lg bg-muted px-3 py-2 text-xs font-bold md:grid"><span>Name and email</span><span>Role and status</span><span>Last sign-in</span></div>
            <ul className="divide-y divide-border">{data.members.map((m,i)=><li key={i} className="grid items-center gap-2 py-3 text-sm md:grid-cols-[1.5fr_1fr_1fr] md:gap-4 md:px-3">
                <div className="min-w-0 break-words"><strong>{m.name}</strong><p className="break-all text-muted-foreground">{m.email || 'No email provided'}</p></div>
                <div>{roleName(m.role)} <span className={'block text-xs '+(m.active?'text-emerald-700 dark:text-emerald-300':'text-muted-foreground')}>{m.active?'Active':'Inactive'}</span></div>
                <div><span className="text-xs text-muted-foreground md:hidden">Last sign-in · </span>{loginLabel(m.lastLogin)}</div>
            </li>)}</ul>
            {!data.members.length && <p>No matching users.</p>}
            <div className="flex flex-wrap items-center justify-between gap-2">
                <Button size="sm" variant="outline" disabled={!page} onClick={()=>setPage(page-1)}>Previous</Button>
                <span className="text-xs">Page {page+1} of {Math.max(1,Math.ceil(data.total/OWNER_PAGE_SIZE))}</span>
                <Button size="sm" variant="outline" disabled={(page+1)*OWNER_PAGE_SIZE>=data.total} onClick={()=>setPage(page+1)}>Next</Button>
            </div>
        </>}
    </section>;
}
