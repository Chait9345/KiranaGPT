-- Base tables for a brand-new Supabase project.
--
-- These objects were first created by hand in the Supabase dashboard, so the
-- repo could not set up a fresh database on its own. This file records them as
-- they existed before 0001. It only creates what is missing, so running it on
-- the existing KiranaGPT project changes nothing.

create table if not exists public.inventory (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users (id),
  item_name text not null,
  stock_level integer default 0,
  price_per_unit numeric default 0,
  last_updated timestamptz default now(),
  unit_type text default 'pcs',
  expiry_date date
);

create table if not exists public.khatabook (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users (id),
  customer_name text not null,
  phone_number text,
  total_debt numeric default 0,
  last_transaction_at timestamptz default now(),
  trust_score integer not null default 100,
  credit_limit numeric not null default 2000
);

-- One row per bill. `items` holds the bill lines, `total_amount` the bill total.
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  owner_id uuid references auth.users (id) on delete cascade,
  customer_id uuid references public.khatabook (id) on delete set null,
  items jsonb not null,
  total_amount numeric not null,
  payment_status text default 'pending'
);

alter table public.inventory enable row level security;
alter table public.khatabook enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'inventory') then
    create policy "Owners can see their own inventory" on public.inventory
      for all using (auth.uid() = owner_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'khatabook') then
    create policy "Owners can see their own ledger" on public.khatabook
      for all using (auth.uid() = owner_id);
  end if;
end;
$$;

create or replace function public.update_modified_column()
returns trigger language plpgsql as $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'update_khatabook_modtime') then
    create trigger update_khatabook_modtime before update on public.khatabook
      for each row execute function public.update_modified_column();
  end if;
end;
$$;
