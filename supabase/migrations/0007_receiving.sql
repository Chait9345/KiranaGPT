-- Receiving goods: what the supplier's bill says, what was really counted, what
-- the supplier still owes, and which printed name is which product.
--
-- Only adds. No existing table, row or function changes, so the app that is
-- live now works the same before and after.
--
-- To go back: supabase/rollback/0007.sql

begin;
set local lock_timeout = '3s';

-- 1. Tables ---------------------------------------------------------------

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  name_key text not null check (name_key <> ''), -- the name without capitals and signs
  created_at timestamptz not null default now(),
  unique (owner_id, name_key),
  unique (id, owner_id)
);

create table if not exists public.deliveries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  supplier_id uuid,
  supplier_name text,
  bill_no text check (char_length(bill_no) <= 40),
  bill_key text, -- the bill number without spaces and signs, to notice the same bill twice
  bill_date date,
  bill_total numeric(12,2) check (bill_total >= 0),
  from_photo boolean not null default false,
  request_id uuid not null,
  request_key text not null,
  created_at timestamptz not null default now(),
  unique (id, owner_id),
  unique (owner_id, request_id),
  foreign key (supplier_id, owner_id) references public.suppliers (id, owner_id)
);
create index if not exists deliveries_owner_created_idx on public.deliveries (owner_id, created_at desc);

-- All amounts of goods are in the shop's own unit, never in cases.
create table if not exists public.delivery_lines (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  delivery_id uuid not null,
  place int not null,
  inventory_id uuid references public.inventory (id) on delete set null,
  item_name text not null,
  unit_type text not null default '',
  bill_text text,                                 -- word for word; empty when typed by hand
  paid numeric(12,3) not null check (paid >= 0),
  free numeric(12,3) not null check (free >= 0),
  counted numeric(12,3) not null check (counted >= 0),
  damaged numeric(12,3) not null check (damaged >= 0),
  owed numeric(12,3) not null generated always as (greatest(paid + free - counted, 0) + damaged) stored,
  amount numeric(12,2) check (amount >= 0),       -- this line on the bill; empty when not known
  cost numeric(12,2) check (cost >= 0),           -- the same, with its share of tax or discount
  read jsonb,                                     -- what the AI read, before the owner checked it
  created_at timestamptz not null default now(),
  check (damaged <= counted),
  unique (id, owner_id),
  foreign key (delivery_id, owner_id) references public.deliveries (id, owner_id) on delete cascade
);
create index if not exists delivery_lines_delivery_idx on public.delivery_lines (delivery_id);
create index if not exists delivery_lines_owed_idx on public.delivery_lines (owner_id, created_at desc) where owed > 0;
create index if not exists delivery_lines_item_idx on public.delivery_lines (inventory_id, created_at desc) where inventory_id is not null;

-- How missing or damaged packs were settled. "replaced" adds stock, the others never do.
create table if not exists public.delivery_fixes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  line_id uuid not null,
  kind text not null check (kind in ('replaced', 'credit', 'closed')),
  quantity numeric(12,3) not null check (quantity > 0),
  amount numeric(12,2) check (amount > 0),
  request_id uuid not null,
  undoes uuid references public.delivery_fixes (id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((kind = 'credit') = (amount is not null)),
  unique (owner_id, request_id),
  foreign key (line_id, owner_id) references public.delivery_lines (id, owner_id) on delete cascade
);
create index if not exists delivery_fixes_line_idx on public.delivery_fixes (line_id);
create unique index if not exists delivery_fixes_undoes_idx on public.delivery_fixes (undoes) where undoes is not null;

create table if not exists public.delivery_cancellations (
  delivery_id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  foreign key (delivery_id, owner_id) references public.deliveries (id, owner_id) on delete cascade
);

-- Names the owner has confirmed. Different sizes are printed differently, so
-- they stay different names.
create table if not exists public.supplier_items (
  supplier_id uuid not null,
  bill_key text not null check (bill_key <> ''),  -- the printed name without capitals and signs
  owner_id uuid not null references auth.users (id) on delete cascade,
  inventory_id uuid not null references public.inventory (id) on delete cascade,
  per_case numeric(12,3) check (per_case > 0),    -- packs in one case, if this supplier counts in cases
  updated_at timestamptz not null default now(),
  primary key (supplier_id, bill_key),
  foreign key (supplier_id, owner_id) references public.suppliers (id, owner_id) on delete cascade
);

-- 2. Each shop sees only its own rows ---------------------------------------

do $$
declare name text;
begin
  foreach name in array array['suppliers', 'deliveries', 'delivery_lines', 'delivery_fixes', 'delivery_cancellations', 'supplier_items'] loop
    execute format('alter table public.%I enable row level security', name);
    execute format('drop policy if exists "Owners keep their own rows" on public.%I', name);
    execute format('create policy "Owners keep their own rows" on public.%I for all using (owner_id = auth.uid()) with check (owner_id = auth.uid())', name);
    execute format('revoke all on public.%I from anon', name);
  end loop;
  -- Saved deliveries are never edited. A mistake is put right with a linked record.
  foreach name in array array['deliveries', 'delivery_lines', 'delivery_fixes', 'delivery_cancellations'] loop
    execute format('revoke update, delete, truncate on public.%I from authenticated', name);
  end loop;
end;
$$;
revoke delete, truncate on public.suppliers, public.supplier_items from authenticated;

-- 3. Saving a delivery --------------------------------------------------------

/* Puts what was counted into stock, once, however often the same request comes. */
create or replace function public.save_delivery(p_delivery jsonb, p_lines jsonb, p_request_id uuid)
returns jsonb language plpgsql security invoker set search_path = pg_catalog
as $save$
declare
  me uuid := auth.uid();
  this_key text := md5((p_delivery - 'again')::text || p_lines::text);
  this_bill text := nullif(p_delivery ->> 'bill_key', '');
  this_date date := (p_delivery ->> 'bill_date')::date;
  this_total numeric := (p_delivery ->> 'bill_total')::numeric;
  supplier uuid;
  earlier uuid;
  saved public.deliveries%rowtype;
  product public.inventory%rowtype;
  line record;
  added jsonb := '{}'; -- products made for this delivery, so the same new one twice is one product
  added_key text;
begin
  if me is null then raise exception 'Shop authentication required'; end if;
  if p_request_id is null then raise exception 'Request id required'; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 200 then
    raise exception 'Delivery is empty';
  end if;

  -- One at a time per shop. A repeated request waits, then finds the saved delivery.
  perform pg_advisory_xact_lock(hashtextextended('kirana receive ' || me::text, 0));
  select * into saved from public.deliveries where owner_id = me and request_id = p_request_id;
  if found then
    if saved.request_key <> this_key then
      raise exception 'Request already used for a different delivery' using detail = saved.id::text;
    end if;
    return jsonb_build_object('ok', true, 'repeated', true, 'delivery_id', saved.id);
  end if;

  if nullif(btrim(p_delivery ->> 'supplier'), '') is not null then
    insert into public.suppliers (owner_id, name, name_key)
      values (me, btrim(p_delivery ->> 'supplier'), p_delivery ->> 'supplier_key')
      on conflict (owner_id, name_key) do update set name = excluded.name
      returning id into supplier;
  end if;

  -- Same supplier and bill number, or, without a number, same day and total.
  if (p_delivery ->> 'again') is distinct from 'true' then
    select d.id into earlier from public.deliveries d
      where d.owner_id = me and d.supplier_id is not distinct from supplier
        and (d.bill_key = this_bill
          or (d.bill_key is null and this_bill is null and d.bill_date = this_date and d.bill_total = this_total))
        and not exists (select 1 from public.delivery_cancellations c where c.delivery_id = d.id)
      order by d.created_at desc limit 1;
    if found then raise exception 'Bill already received' using detail = earlier::text; end if;
  end if;

  insert into public.deliveries
    (owner_id, supplier_id, supplier_name, bill_no, bill_key, bill_date, bill_total, from_photo, request_id, request_key)
  values (me, supplier, nullif(btrim(p_delivery ->> 'supplier'), ''), nullif(btrim(p_delivery ->> 'bill_no'), ''), this_bill,
    this_date, this_total, coalesce((p_delivery ->> 'from_photo')::boolean, false), p_request_id, this_key)
  returning * into saved;

  -- Always lock products in the same order, so a sale at the same moment never gets stuck.
  perform 1 from public.inventory where owner_id = me
    and id in (select (l ->> 'inventory_id')::uuid from jsonb_array_elements(p_lines) l) order by id for update;

  for line in
    select x.* from rows from (jsonb_to_recordset(p_lines) as (
        inventory_id uuid, new_item jsonb, bill_text text, bill_key text, per_case numeric,
        paid numeric, free numeric, counted numeric, damaged numeric, amount numeric, cost numeric, read jsonb))
      with ordinality as x (inventory_id, new_item, bill_text, bill_key, per_case,
        paid, free, counted, damaged, amount, cost, read, place)
    order by x.place
  loop
    if line.inventory_id is not null then
      select * into product from public.inventory where owner_id = me and id = line.inventory_id;
      if not found then raise exception 'Product unavailable'; end if;
    else
      if nullif(btrim(line.new_item ->> 'item_name'), '') is null or (line.new_item ->> 'price_per_unit')::numeric is null
        or (line.new_item ->> 'price_per_unit')::numeric < 0 then
        raise exception 'Check the new product';
      end if;
      added_key := line.new_item::text;
      if added ? added_key then
        select * into product from public.inventory where owner_id = me and id = (added ->> added_key)::uuid;
      else
        insert into public.inventory (owner_id, item_name, unit_type, price_per_unit, stock_level)
          values (me, btrim(line.new_item ->> 'item_name'), coalesce(btrim(line.new_item ->> 'unit_type'), ''),
            round((line.new_item ->> 'price_per_unit')::numeric, 2), 0)
          returning * into product;
        added := added || jsonb_build_object(added_key, product.id);
      end if;
    end if;

    if line.paid is null or line.free is null or line.counted is null or line.damaged is null
      or least(line.paid, line.free, line.damaged) < 0 or line.damaged > line.counted
      or greatest(line.paid, line.free, line.counted) = 0 or greatest(line.paid, line.free, line.counted) > 1000000
      or exists (select 1 from unnest(array[line.paid, line.free, line.counted, line.damaged]) q
        where q <> round(q, case when public.is_loose_unit(product.unit_type) then 3 else 0 end)) then
      raise exception 'Check quantities';
    end if;

    update public.inventory set stock_level = coalesce(stock_level, 0) + line.counted - line.damaged, last_updated = now()
      where owner_id = me and id = product.id;
    if not found then raise exception 'Stock update failed'; end if;

    insert into public.delivery_lines
      (owner_id, delivery_id, place, inventory_id, item_name, unit_type, bill_text, paid, free, counted, damaged, amount, cost, read)
    values (me, saved.id, line.place, product.id, product.item_name, coalesce(product.unit_type, ''), nullif(btrim(line.bill_text), ''),
      line.paid, line.free, line.counted, line.damaged, line.amount, line.cost, line.read);

    if supplier is not null and nullif(line.bill_key, '') is not null then
      insert into public.supplier_items (supplier_id, bill_key, owner_id, inventory_id, per_case)
        values (supplier, line.bill_key, me, product.id, line.per_case)
        on conflict (supplier_id, bill_key) do update set inventory_id = excluded.inventory_id,
          per_case = coalesce(excluded.per_case, supplier_items.per_case), updated_at = now();
    end if;
  end loop;

  return jsonb_build_object('ok', true, 'repeated', false, 'delivery_id', saved.id);
end;
$save$;

-- 4. Missing and damaged packs ------------------------------------------------

/* Records what the supplier did about them. Only packs that really came add stock. */
create or replace function public.fix_delivery_line(
  p_line_id uuid, p_kind text, p_quantity numeric, p_amount numeric, p_request_id uuid
) returns jsonb language plpgsql security invoker set search_path = pg_catalog
as $fix$
declare
  me uuid := auth.uid();
  line public.delivery_lines%rowtype;
  fix public.delivery_fixes%rowtype;
  settled numeric;
begin
  if me is null then raise exception 'Shop authentication required'; end if;
  if p_request_id is null then raise exception 'Request id required'; end if;
  perform pg_advisory_xact_lock(hashtextextended('kirana receive ' || me::text, 0));

  select * into fix from public.delivery_fixes where owner_id = me and request_id = p_request_id;
  if found then
    if fix.line_id is distinct from p_line_id or fix.kind is distinct from p_kind
      or fix.quantity is distinct from p_quantity or fix.amount is distinct from p_amount then
      raise exception 'Request already used';
    end if;
    return jsonb_build_object('ok', true, 'repeated', true, 'fix_id', fix.id);
  end if;

  select * into line from public.delivery_lines where owner_id = me and id = p_line_id;
  if not found or exists (select 1 from public.delivery_cancellations c where c.delivery_id = line.delivery_id) then
    raise exception 'Delivery unavailable';
  end if;
  if p_kind is null or p_kind not in ('replaced', 'credit', 'closed') or p_quantity is null or p_quantity <= 0
    or p_quantity <> round(p_quantity, case when public.is_loose_unit(line.unit_type) then 3 else 0 end) then
    raise exception 'Check quantities';
  end if;
  if (p_kind = 'credit') <> (p_amount is not null) or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'Check amount';
  end if;
  select coalesce(sum(case when undoes is null then quantity else -quantity end), 0) into settled
    from public.delivery_fixes where owner_id = me and line_id = line.id;
  if p_quantity > line.owed - settled then raise exception 'More than is missing'; end if;

  if p_kind = 'replaced' then
    update public.inventory set stock_level = coalesce(stock_level, 0) + p_quantity, last_updated = now()
      where owner_id = me and id = line.inventory_id;
    if not found then raise exception 'Product unavailable'; end if;
  end if;
  insert into public.delivery_fixes (owner_id, line_id, kind, quantity, amount, request_id)
    values (me, line.id, p_kind, p_quantity, p_amount, p_request_id) returning * into fix;
  return jsonb_build_object('ok', true, 'repeated', false, 'fix_id', fix.id);
end;
$fix$;

/* Takes back one of those records. Both stay in the history. */
create or replace function public.undo_delivery_fix(p_fix_id uuid)
returns jsonb language plpgsql security invoker set search_path = pg_catalog
as $undo$
declare
  me uuid := auth.uid();
  fix public.delivery_fixes%rowtype;
  line public.delivery_lines%rowtype;
begin
  if me is null then raise exception 'Shop authentication required'; end if;
  perform pg_advisory_xact_lock(hashtextextended('kirana receive ' || me::text, 0));
  select * into fix from public.delivery_fixes where owner_id = me and id = p_fix_id and undoes is null;
  if not found then raise exception 'Delivery unavailable'; end if;
  if exists (select 1 from public.delivery_fixes where undoes = fix.id) then
    return jsonb_build_object('ok', true, 'repeated', true);
  end if;
  select * into line from public.delivery_lines where owner_id = me and id = fix.line_id;
  if exists (select 1 from public.delivery_cancellations c where c.delivery_id = line.delivery_id) then
    raise exception 'Delivery unavailable';
  end if;
  if fix.kind = 'replaced' then
    update public.inventory set stock_level = stock_level - fix.quantity, last_updated = now()
      where owner_id = me and id = line.inventory_id and stock_level >= fix.quantity;
    if not found then raise exception 'Some of it is already sold'; end if;
  end if;
  insert into public.delivery_fixes (owner_id, line_id, kind, quantity, amount, request_id, undoes)
    values (me, fix.line_id, fix.kind, fix.quantity, fix.amount, gen_random_uuid(), fix.id);
  return jsonb_build_object('ok', true, 'repeated', false);
end;
$undo$;

/* Takes a whole delivery back out of stock. It stays in the list, marked cancelled. */
create or replace function public.cancel_delivery(p_delivery_id uuid)
returns jsonb language plpgsql security invoker set search_path = pg_catalog
as $cancel$
declare
  me uuid := auth.uid();
  line record;
begin
  if me is null then raise exception 'Shop authentication required'; end if;
  perform pg_advisory_xact_lock(hashtextextended('kirana receive ' || me::text, 0));
  if not exists (select 1 from public.deliveries where owner_id = me and id = p_delivery_id) then
    raise exception 'Delivery unavailable';
  end if;
  if exists (select 1 from public.delivery_cancellations where delivery_id = p_delivery_id) then
    return jsonb_build_object('ok', true, 'repeated', true);
  end if;

  for line in
    select l.inventory_id as id, sum(l.counted - l.damaged + coalesce(f.came, 0)) as qty
    from public.delivery_lines l
    left join lateral (select sum(case when undoes is null then quantity else -quantity end) as came
      from public.delivery_fixes where line_id = l.id and kind = 'replaced') f on true
    where l.owner_id = me and l.delivery_id = p_delivery_id and l.inventory_id is not null
    group by l.inventory_id order by l.inventory_id
  loop
    update public.inventory set stock_level = stock_level - line.qty, last_updated = now()
      where owner_id = me and id = line.id and stock_level >= line.qty;
    if not found then raise exception 'Some of it is already sold'; end if;
  end loop;

  insert into public.delivery_cancellations (delivery_id, owner_id) values (p_delivery_id, me);
  return jsonb_build_object('ok', true, 'repeated', false);
end;
$cancel$;

commit;
