-- Private study material is accessible only through the app's owner or
-- school routes. No public links, anon policies or changes to other buckets.
do $$
begin
    if exists (select 1 from storage.buckets where id = 'study-note-files' and public) then
        raise exception 'study-note-files must be private';
    end if;
    insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
    values ('study-note-files','study-note-files',false,3145728,array['image/png','image/jpeg','application/pdf'])
    on conflict (id) do nothing;
end;
$$;
