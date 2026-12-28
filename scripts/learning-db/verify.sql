do $$
begin
 if has_function_privilege('anon','public.learning_pdf_until(text)','EXECUTE')
 or has_function_privilege('authenticated','public.learning_pdf_until(text)','EXECUTE')
 or not has_function_privilege('service_role','public.learning_pdf_until(text)','EXECUTE')
 or exists (select from pg_roles where rolname in ('anon','authenticated','service_role')
            and has_schema_privilege(rolname,'learning_private','USAGE'))
 or public.learning_pdf_until(null) is not null
 then raise exception 'Unexpected learning permissions'; end if;
end $$;
