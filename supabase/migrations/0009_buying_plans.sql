-- What the owner knows about buying (how much usually sells, packs, how long the
-- supplier takes), festivals and market days, and saved buying plans.
--
-- Only adds. A plan never changes stock: only received goods do.
--
-- To go back: supabase/rollback/0009.sql

begin;
set local lock_timeout = '3s';

create table if not exists public.plan_settings (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  lead_days int not null default 1 check (lead_days between 0 and 60),      -- from ordering until the goods are here
  cover_days int not null default 3 check (cover_days between 1 and 60),    -- how long a purchase should last
  safety_days int not null default 1 check (safety_days between 0 and 60),
  reserve numeric(12,2) not null default 0 check (reserve >= 0),            -- money to keep back
  slow_days int not null default 30 check (slow_days between 7 and 365),    -- without a sale for this long is slow
  expiry_days int not null default 30 check (expiry_days between 1 and 365),
  updated_at timestamptz not null default now()
);

create table if not exists public.item_plans (
  inventory_id uuid primary key references public.inventory (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  typical_daily numeric(12,3) check (typical_daily > 0),   -- the owner's own estimate, never mixed with sales
  reorder_level numeric(12,3) check (reorder_level > 0),
  pack numeric(12,3) check (pack > 0),
  minimum numeric(12,3) check (minimum > 0),
  room numeric(12,3) check (room >= 0),
  shelf_days int check (shelf_days between 1 and 3650),
  lead_days int check (lead_days between 0 and 60),
  buy_price numeric(12,2) check (buy_price > 0),           -- what the supplier asks now, typed in by the owner
  slow_days int check (slow_days between 7 and 730),
  essential boolean not null default false,
  paused boolean not null default false,                   -- seasonal, or kept on purpose
  updated_at timestamptz not null default now()
);
create index if not exists item_plans_owner_idx on public.item_plans (owner_id);

create table if not exists public.demand_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  starts date not null,
  ends date not null,
  percent int not null check (percent between -100 and 500 and percent <> 0), -- the owner's own guess
  created_at timestamptz not null default now(),
  check (ends >= starts and ends - starts <= 60)
);
create index if not exists demand_events_owner_idx on public.demand_events (owner_id, ends);

-- Every calculation is a new version. Together with the facts it was made from, it can be checked later.
create table if not exists public.purchase_plans (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  series uuid not null,
  version int not null check (version > 0),
  budget numeric(12,2) not null check (budget >= 0),
  reserve numeric(12,2) not null check (reserve >= 0),
  spent numeric(12,2) not null check (spent >= 0),
  plan jsonb not null,       -- lines and what was left out
  fixed jsonb not null default '{}',  -- amounts the owner chose
  facts jsonb not null,      -- settings, methods and the stock and prices it stands on
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  unique (owner_id, series, version),
  check (spent <= greatest(budget - reserve, 0))   -- never more than there is, whatever the app says
);
create index if not exists purchase_plans_owner_idx on public.purchase_plans (owner_id, created_at desc);

do $$
declare name text;
begin
  foreach name in array array['plan_settings', 'item_plans', 'demand_events', 'purchase_plans'] loop
    execute format('alter table public.%I enable row level security', name);
    execute format('drop policy if exists "Owners keep their own rows" on public.%I', name);
    execute format('revoke all on public.%I from anon', name);
  end loop;
  foreach name in array array['plan_settings', 'demand_events', 'purchase_plans'] loop
    execute format('create policy "Owners keep their own rows" on public.%I for all using (owner_id = auth.uid()) with check (owner_id = auth.uid())', name);
  end loop;
end;
$$;
create policy "Owners keep their own rows" on public.item_plans for all using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and exists (select 1 from public.inventory i where i.id = inventory_id and i.owner_id = auth.uid()));
-- A saved plan is never rewritten. It can only be approved.
revoke update, delete, truncate on public.purchase_plans from authenticated;
grant update (approved_at) on public.purchase_plans to authenticated;

commit;
