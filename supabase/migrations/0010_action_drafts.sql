-- What the owner asked for by voice or text, before it is confirmed. And a
-- record of AI calls without any words from them.
--
-- Only adds. A draft changes nothing. Confirming it uses the same checkout and
-- payment functions as the screens, with the draft's id as the request id, so
-- pressing twice still makes one sale.
--
-- To go back: supabase/rollback/0010.sql

begin;
set local lock_timeout = '3s';

create table if not exists public.action_drafts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('sale', 'payment')),
  payload jsonb not null,
  version int not null default 1 check (version > 0),   -- a confirmation counts only for the version that was on the screen
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '15 minutes',
  done_at timestamptz,
  cancelled_at timestamptz,
  result jsonb
);
create index if not exists action_drafts_owner_idx on public.action_drafts (owner_id, created_at desc);

-- Never the question, the answer, a name or a photo. Only how it went.
create table if not exists public.ai_calls (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  feature text not null check (feature in ('bill', 'match', 'assistant', 'task', 'voice', 'dimaag')),
  model text check (char_length(model) <= 80),
  ms int not null check (ms >= 0),
  ok boolean not null,
  problem text check (char_length(problem) <= 40),   -- a code like aiBusy
  tokens_in int check (tokens_in >= 0),
  tokens_out int check (tokens_out >= 0)
);
create index if not exists ai_calls_owner_idx on public.ai_calls (owner_id, created_at desc);

alter table public.action_drafts enable row level security;
alter table public.ai_calls enable row level security;
drop policy if exists "Owners keep their own rows" on public.action_drafts;
create policy "Owners keep their own rows" on public.action_drafts for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "Owners keep their own rows" on public.ai_calls;
create policy "Owners keep their own rows" on public.ai_calls for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
revoke all on public.action_drafts, public.ai_calls from anon;
revoke delete, truncate on public.action_drafts from authenticated;
revoke update, delete, truncate on public.ai_calls from authenticated;

commit;
