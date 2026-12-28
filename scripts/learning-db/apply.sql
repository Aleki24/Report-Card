-- Draft only. Run under a trusted migration owner, outside automatic migrations.
begin;
create schema if not exists learning_private;
revoke all on schema learning_private from public, anon, authenticated, service_role;
create table if not exists learning_private.grants (
  event_id text primary key check (length(trim(event_id)) > 0),
  account text not null check (length(trim(account)) > 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (isfinite(ends_at) and ends_at > starts_at and isfinite(starts_at)),
  recorded_at timestamptz not null default now(),
  recorded_by text not null default session_user
);
create index if not exists learning_accounts on learning_private.grants(account, ends_at);
-- Accept out-of-order reversals. A revoked event can never be replayed.
create table if not exists learning_private.revocations (
  event_id text primary key,
  reversal_id text unique not null check (length(trim(reversal_id)) > 0),
  recorded_at timestamptz not null default now(),
  recorded_by text not null default session_user
);
alter table learning_private.grants enable row level security;
alter table learning_private.revocations enable row level security;
revoke all on learning_private.grants, learning_private.revocations from public, anon, authenticated, service_role;
-- Only the authenticated server calls this. No tenant/client claims are accepted.
create or replace function public.learning_pdf_until(p_account text) returns timestamptz
language sql stable security definer set search_path = '' as $$
  with eligible as (
    select u.id, u.school_id, u.role from public.users u
    where u.id = p_account and u.is_active is true
      and (u.role <> 'STUDENT' or exists (
        select 1 from public.students s where s.id=u.id and s.school_id=u.school_id
          and s.status not in ('TRANSFERRED','DEACTIVATED')))
  ), valid as (
    select g.ends_at from eligible u join learning_private.grants g on g.account=u.id
    where g.starts_at <= now() and now() < g.ends_at
      and not exists (select 1 from learning_private.revocations r where r.event_id=g.event_id)
    union all
    select ((i.period_end + 1)::timestamp at time zone 'Africa/Nairobi')
    from eligible u join public.students s on s.id=u.id and s.school_id=u.school_id
      join public.school_invoices i on i.school_id=s.school_id
    where u.role='STUDENT' and s.status='ACTIVE' and i.status='PAID'
      and i.paid_at <= now() and i.paid_amount > 0 and nullif(trim(i.confirmed_by),'') is not null
      and (now() at time zone 'Africa/Nairobi')::date between i.period_start and i.period_end
  )
  select least(max(ends_at), now()+interval '30 seconds') from valid having count(*) > 0
$$;
revoke all on function public.learning_pdf_until(text) from public, anon, authenticated;
grant execute on function public.learning_pdf_until(text) to service_role;
commit;
