-- Owner-published, plain-text study books. Clerk is verified in the API.
-- No access via public Supabase clients, including authenticated browser sessions.
create table public.study_notes (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 140),
  summary text not null default '' check (char_length(summary) <= 600),
  subject_id uuid not null references public.subjects(id),
  grade_id uuid not null references public.grades(id),
  pathway text check (pathway in ('STEM','SOCIAL_SCIENCES','ARTS_SPORTS')),
  cover text not null check (cover in ('ocean','forest','plum','sunset')),
  chapters jsonb not null check (jsonb_typeof(chapters) = 'array' and jsonb_array_length(chapters) between 1 and 60),
  chapter_count integer generated always as (jsonb_array_length(chapters)) stored,
  published boolean not null default false,
  revision integer not null default 1,
  edited_by text not null,
  updated_at timestamptz not null default now()
);
create index study_notes_subject_idx on public.study_notes(subject_id,grade_id);
create index study_notes_grade_idx on public.study_notes(grade_id);
create index study_notes_recent_idx on public.study_notes(updated_at desc,id);
create table public.study_note_schools (
  note_id uuid not null references public.study_notes(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  primary key (note_id,school_id)
);
create index study_note_schools_school_idx on public.study_note_schools(school_id,note_id);
create table public.study_reading (
  user_id text not null references public.users(id) on delete cascade,
  school_id uuid not null,
  note_id uuid not null,
  revision integer not null check (revision > 0),
  chapter integer not null check (chapter between 0 and 59),
  finished boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id,school_id,note_id),
  foreign key (note_id, school_id) references public.study_note_schools(note_id,school_id) on delete cascade
);
create index study_reading_link_idx on public.study_reading(note_id,school_id);

alter table public.study_notes enable row level security;
alter table public.study_note_schools enable row level security;
alter table public.study_reading enable row level security;
revoke all on public.study_notes, public.study_note_schools, public.study_reading from public, anon, authenticated;
grant select,insert,update on public.study_notes, public.study_reading to service_role;
grant select,insert,delete on public.study_note_schools to service_role;

-- Replace the audience in the same transaction as the content. A saved
-- draft can never become visible between two separate REST writes.
create function public.save_study_note(p_note jsonb, p_editor text)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  book uuid := (p_note->>'id')::uuid;
  selected uuid[] := array(select distinct value::uuid from jsonb_array_elements_text(p_note->'schools'));
  subject uuid := (p_note->>'subject_id')::uuid;
  grade uuid := (p_note->>'grade_id')::uuid;
  publish boolean := (p_note->>'published')::boolean;
begin
  if publish and (cardinality(selected) = 0 or exists (
    select 1 from unnest(selected) target(school)
    where not exists (select 1 from public.schools s where s.id=target.school and s.approval_status='APPROVED')
       or not exists (select 1 from public.grade_streams g where g.school_id=target.school and g.grade_id=grade)
       or not exists (select 1 from public.school_subject_catalogue c where c.school_id=target.school and c.id=subject)
  )) then raise exception 'Ineligible resource audience' using errcode='22023'; end if;
  if book is null then
    insert into public.study_notes(title,summary,subject_id,grade_id,pathway,cover,chapters,published,edited_by)
    values(p_note->>'title',p_note->>'summary',subject,grade,p_note->>'pathway',p_note->>'cover',p_note->'chapters',publish,p_editor)
    returning id into book;
  else
    update public.study_notes set title=p_note->>'title',summary=p_note->>'summary',subject_id=subject,
      grade_id=grade,pathway=p_note->>'pathway',cover=p_note->>'cover',chapters=p_note->'chapters',
      published=publish,edited_by=p_editor,updated_at=now(),revision=revision+1
    where id=book and revision=(p_note->>'revision')::integer;
    if not found then raise exception 'Resource changed' using errcode='40001'; end if;
    delete from public.study_note_schools where note_id=book and not(school_id=any(selected));
  end if;
  insert into public.study_note_schools(note_id,school_id)
    select book,unnest(selected) on conflict do nothing;
  return book;
end;
$$;
revoke all on function public.save_study_note(jsonb,text) from public, anon, authenticated;
grant execute on function public.save_study_note(jsonb,text) to service_role;
