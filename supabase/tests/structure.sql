-- One JSON picture of the public schema: no rows, only structure. Run it on the
-- live project and on a database built from the migrations, then compare. Any
-- difference means someone changed the database without changing the repo.
-- Text is sorted with collate "C", because servers sort letters differently.
select jsonb_pretty(jsonb_build_object(
  'columns', (select jsonb_object_agg(t, cols) from (
      select table_name t, jsonb_agg(column_name || ' ' || udt_name
        || case when udt_name = 'numeric' and numeric_precision is not null then format('(%s,%s)', numeric_precision, numeric_scale) else '' end
        || case when is_nullable = 'NO' then ' not null' else '' end
        || coalesce(' default ' || column_default, '') order by column_name) cols
      from information_schema.columns where table_schema = 'public' group by table_name) c),
  'constraints', (select jsonb_agg(conrelid::regclass::text || ' ' || conname || ' ' || pg_get_constraintdef(oid)
      order by conrelid::regclass::text collate "C", conname)
      from pg_constraint where connamespace = 'public'::regnamespace and contype <> 'n'),
  'indexes', (select jsonb_agg(indexdef order by indexname) from pg_indexes where schemaname = 'public'),
  'triggers', (select jsonb_agg(pg_get_triggerdef(t.oid) order by tgname) from pg_trigger t
      join pg_class c on c.oid = t.tgrelid where not tgisinternal and c.relnamespace = 'public'::regnamespace),
  'rls', (select jsonb_agg(relname || ' ' || relrowsecurity order by relname) from pg_class
      where relnamespace = 'public'::regnamespace and relkind = 'r'),
  'policies', (select jsonb_agg(tablename || ' | ' || policyname || ' | ' || cmd || ' | ' || array_to_string(roles, ',')
      || ' | using ' || coalesce(qual, '-') || ' | check ' || coalesce(with_check, '-') order by tablename, policyname)
      from pg_policies where schemaname = 'public'),
  'grants', (select jsonb_agg(line order by line collate "C") from (
      select table_name || ' ' || grantee || ' ' || string_agg(privilege_type, ',' order by privilege_type) as line
      from information_schema.role_table_grants
      where table_schema = 'public' and grantee in ('anon', 'authenticated') group by table_name, grantee) g),
  'functions', (select jsonb_object_agg(proname || '(' || pg_get_function_identity_arguments(oid) || ')',
      jsonb_build_object('returns', pg_get_function_result(oid), 'security_definer', prosecdef,
        'config', array_to_string(proconfig, ';'),
        'body_md5', md5(regexp_replace(prosrc, '\s+', ' ', 'g'))))
      from pg_proc where pronamespace = 'public'::regnamespace)
)) as structure;
