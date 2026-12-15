-- Run at 00:05 Nairobi time. The application also fills missing invoices on access.
create extension if not exists pg_cron;

create unique index if not exists school_invoice_paid_reference
  on public.school_invoices (upper(btrim(payment_ref)))
  where status = 'PAID' and payment_ref is not null;

-- Only aggregate account counts leave the database. The API checks verified ownership.
create or replace function public.owner_account_counts()
returns table (school_id uuid, account_role text, total bigint, active bigint)
language sql stable security invoker set search_path = ''
as $$
  select u.school_id, coalesce(u.role::text, 'PENDING'), count(*),
         count(*) filter (where u.is_active is not false)
  from public.users u join public.schools s on s.id = u.school_id
  where s.approval_status = 'APPROVED'
  group by u.school_id, u.role
$$;
revoke all on function public.owner_account_counts() from public, anon, authenticated;
grant execute on function public.owner_account_counts() to service_role;

select cron.schedule('skulbase-term-opening', '5 21 * * *', $job$
  with opening as (
    select distinct on (t.school_id) t.school_id, t.name, y.name as year_name, t.start_date, t.end_date
    from public.terms t
    join public.schools s on s.id = t.school_id
    left join public.academic_years y on y.id = t.academic_year_id and y.school_id = t.school_id
    where s.approval_status = 'APPROVED' and s.onboarding_completed
      and t.start_date = (now() at time zone 'Africa/Nairobi')::date
      and t.end_date >= t.start_date
    order by t.school_id, t.is_current desc, t.id
  )
  insert into public.school_invoices
    (school_id,label,cycle,period_start,period_end,learners,plan,amount,status,due_date)
  select t.school_id, concat_ws(' ',t.name,t.year_name), 'TERM', t.start_date, t.end_date,
    (select count(*) from public.students st where st.school_id = t.school_id and st.status = 'ACTIVE'),
    'Skulbase', 3500, 'DUE', t.start_date
  from opening t
  where not exists (select 1 from public.school_invoices i where i.school_id = t.school_id
      and (i.period_start = t.start_date or (i.status <> 'VOID' and t.start_date between i.period_start and i.period_end)))
  on conflict do nothing;
$job$);
