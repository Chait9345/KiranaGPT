begin;
set local lock_timeout = '3s';
create or replace function public.decay_khatabook_trust_scores()
returns void language plpgsql security invoker as $$
begin
  -- Legacy ledger visits must never mutate trust scores.
  return;
end;
$$;
alter table public.khatabook add column if not exists updated_at timestamptz;
commit;
