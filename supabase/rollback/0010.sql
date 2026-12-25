-- Takes 0010 back out. Sales and payments that were confirmed stay.
begin;
drop table if exists public.action_drafts, public.ai_calls;
commit;
