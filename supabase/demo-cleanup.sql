-- Deletes demo shops older than 30 days, with everything in them. It cannot be undone.
-- It only touches shops opened with "Try a demo shop": those accounts have no email or
-- password, so after a month nobody can sign in to them again.
-- Run it by hand in the SQL Editor when the list of users gets long.
with old as (
  select id from auth.users where is_anonymous and created_at < now() - interval '30 days'
), items as (
  delete from public.inventory where owner_id in (select id from old)
), customers as (
  delete from public.khatabook where owner_id in (select id from old)
)
delete from auth.users where id in (select id from old);
