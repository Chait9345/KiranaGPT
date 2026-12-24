-- What every item cost, which batch it belongs to, and a record of every stock
-- change. This is what profit, blocked money, expiry and the forecast stand on.
--
-- Only adds. Existing stock, bills and balances do not change. The cost of
-- today's stock is not known, so it stays unknown until the owner types it in
-- or new goods come. Nothing is guessed from selling prices.
--
-- How cost works (weighted average):
--   * Goods from a delivery come in with what they really cost: the bill line
--     with its share of tax or discount, over the good packs that came. Free
--     packs make each one cheaper.
--   * Stock without a known cost is always older, so it is sold first. Those
--     sales have no cost, and profit says so instead of guessing.
--   * A bill keeps the cost of its goods from the moment of the sale.
--
-- To go back: supabase/rollback/0008.sql

begin;
set local lock_timeout = '3s';

-- 1. Tables ---------------------------------------------------------------

alter table public.inventory
  add column if not exists costed_qty numeric(12,3) not null default 0 check (costed_qty >= 0),       -- stock whose cost is known
  add column if not exists costed_value numeric(14,4) not null default 0 check (costed_value >= 0),   -- and what it cost altogether
  add column if not exists tracked_since timestamptz not null default now();                          -- stock changes are recorded from here on

create table if not exists public.batches (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  inventory_id uuid not null references public.inventory (id) on delete cascade,
  delivery_id uuid references public.deliveries (id) on delete set null, -- the delivery it came with
  label text check (char_length(label) <= 60),
  expiry date,
  date_kind text not null default 'expiry' check (date_kind in ('expiry', 'best_before')),
  made_on date,
  mrp numeric(12,2) check (mrp >= 0),
  unit_cost numeric(14,4) check (unit_cost >= 0),
  received numeric(12,3) not null check (received > 0),
  remaining numeric(12,3) not null check (remaining >= 0),
  created_at timestamptz not null default now(),
  check (remaining <= received),
  check (expiry is not null or label is not null),
  check (made_on is null or expiry is null or made_on <= expiry)
);
create index if not exists batches_item_idx on public.batches (inventory_id, expiry) where remaining > 0;
create index if not exists batches_owner_idx on public.batches (owner_id, expiry) where remaining > 0;

-- One row for every change of stock. Written by the database itself, never by the app.
create table if not exists public.stock_moves (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  inventory_id uuid not null references public.inventory (id) on delete cascade,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('opening', 'count', 'sale', 'cancel', 'delivery', 'fix', 'writeoff', 'cost')),
  change numeric(12,3) not null,
  stock_after numeric(12,3) not null,
  cost numeric(14,4),      -- value that moved with it, minus when it left; empty when not known
  ref uuid,                -- the bill, delivery, fix or request
  detail jsonb             -- batches it was taken from, the known part of a cost, and money that had no stock left to go to
);
create index if not exists stock_moves_item_idx on public.stock_moves (inventory_id, id desc);
create index if not exists stock_moves_owner_idx on public.stock_moves (owner_id, created_at desc);
create index if not exists stock_moves_ref_idx on public.stock_moves (ref) where ref is not null;
create unique index if not exists stock_moves_writeoff_idx on public.stock_moves (owner_id, ref) where kind = 'writeoff';

alter table public.batches enable row level security;
alter table public.stock_moves enable row level security;
drop policy if exists "Owners see their own batches" on public.batches;
create policy "Owners see their own batches" on public.batches for select using (owner_id = auth.uid());
drop policy if exists "Owners see their own stock changes" on public.stock_moves;
create policy "Owners see their own stock changes" on public.stock_moves for select using (owner_id = auth.uid());
-- Only the functions below write here.
revoke all on public.batches, public.stock_moves from anon, authenticated;
grant select on public.batches, public.stock_moves to authenticated;

/* Packs that may not be sold any more: past an expiry date. "Best before" is only a warning. */
create or replace function public.expired_stock(p_item uuid)
returns numeric language sql stable security invoker set search_path = pg_catalog
as $$
  select coalesce(sum(remaining), 0) from public.batches
  where inventory_id = p_item and date_kind = 'expiry' and expiry < (now() at time zone 'Asia/Kolkata')::date
$$;

-- 2. Every change of stock is recorded --------------------------------------

/*
 * Runs with the table owner's rights, so the app itself cannot write the record.
 * It only ever writes about the row that is being changed, and the rules on
 * public.inventory have already decided who may change that.
 * A function says what it is doing in kirana.move. Anything else is the owner correcting a number.
 */
create or replace function public.track_stock()
returns trigger language plpgsql security definer set search_path = pg_catalog
as $track$
declare
  told jsonb := coalesce(nullif(current_setting('kirana.move', true), ''), '{}')::jsonb;
  what text := coalesce(told ->> 'kind', case tg_op when 'INSERT' then 'opening' else 'count' end);
  given numeric := (told ->> 'cost')::numeric;
  before numeric := case tg_op when 'INSERT' then 0 else coalesce(old.stock_level, 0) end;
  had numeric := case tg_op when 'INSERT' then 0 else old.costed_qty end;
  worth numeric := case tg_op when 'INSERT' then 0 else old.costed_value end;
  change numeric := coalesce(new.stock_level, 0) - before;
  loose numeric := greatest(before - had, 0); -- stock without a known cost
  taken numeric;
  value numeric;
  left_over numeric := (told ->> 'left')::numeric;
  used jsonb := '[]';
  batch record;
  need numeric;
  part numeric;
  known numeric; -- what the costed part was worth, when only some of the goods had a cost
begin
  perform set_config('kirana.move', '', true);
  new.costed_qty := had;
  new.costed_value := worth;
  if tg_op = 'INSERT' then new.tracked_since := now(); else new.tracked_since := old.tracked_since; end if;

  if change > 0 and given is not null then
    value := given;
    new.costed_qty := had + change;
    new.costed_value := worth + given;
  elsif change < 0 and given is not null then -- goes out for exactly what it came in for
    value := -least(given, worth);
    new.costed_qty := greatest(had + change, 0);
    new.costed_value := worth + value;
    left_over := nullif(given + value, 0);
  elsif change < 0 then
    taken := greatest(-change - loose, 0);
    part := case when taken <= 0 then 0 when taken >= had then worth else round(worth * taken / had, 4) end;
    new.costed_qty := greatest(had - taken, 0);
    new.costed_value := worth - part;
    if loose = 0 then value := -part; end if;
    if loose > 0 and part > 0 then known := part; end if;
  elsif change = 0 and what = 'cost' then -- the owner typed in what the rest of the stock cost
    value := loose * given;
    new.costed_qty := before;
    new.costed_value := worth + value;
  elsif change = 0 and given is not null then -- money back from the supplier
    value := case when had > 0 then greatest(given, -worth) else 0 end;
    new.costed_value := worth + value;
    left_over := nullif(given - value + coalesce(left_over, 0), 0);
  elsif change = 0 and tg_op = 'UPDATE' then
    return new;
  end if;
  if new.costed_qty = 0 and new.costed_value > 0 then
    left_over := nullif(coalesce(left_over, 0) + new.costed_value, 0);
    new.costed_value := 0;
  end if;

  -- Batches. Goods leave from the batch with the earliest date first.
  used := '[]';
  if change < 0 then
    need := -change;
    if what = 'count' then -- we do not know which one, so batches shrink only when they no longer fit
      select greatest(coalesce(sum(remaining), 0) - coalesce(new.stock_level, 0), 0) into need from public.batches where inventory_id = new.id;
    end if;
    for batch in
      select b.id, b.remaining from public.batches b where b.inventory_id = new.id and b.remaining > 0
        and (what <> 'sale' or b.date_kind <> 'expiry' or b.expiry is null or b.expiry >= (now() at time zone 'Asia/Kolkata')::date)
        and (told ->> 'batch' is null or b.id = (told ->> 'batch')::uuid)
      order by (told ->> 'delivery' is not null and b.delivery_id is not distinct from (told ->> 'delivery')::uuid) desc,
        b.expiry nulls last, b.created_at, b.id for update
    loop
      exit when need <= 0;
      part := least(need, batch.remaining);
      update public.batches set remaining = remaining - part where id = batch.id;
      used := used || jsonb_build_object('id', batch.id, 'qty', part);
      need := need - part;
    end loop;
  elsif change > 0 and jsonb_typeof(told -> 'batch_in') = 'object' then
    insert into public.batches (owner_id, inventory_id, delivery_id, label, expiry, date_kind, made_on, mrp, unit_cost, received, remaining)
      select new.owner_id, new.id, (told ->> 'ref')::uuid, x.label, x.expiry, x.date_kind, x.made_on, x.mrp, round(given / change, 4), change, change
      from jsonb_to_record(told -> 'batch_in') as x (label text, expiry date, date_kind text, made_on date, mrp numeric);
  elsif change > 0 and jsonb_typeof(told -> 'batches') = 'array' then -- a cancelled sale goes back where it came from
    for batch in select x.id, x.qty from jsonb_to_recordset(told -> 'batches') as x (id uuid, qty numeric) loop
      update public.batches b set remaining = least(b.remaining + batch.qty, b.received) where b.id = batch.id and b.inventory_id = new.id;
    end loop;
  end if;

  insert into public.stock_moves (owner_id, inventory_id, kind, change, stock_after, cost, ref, detail)
    select new.owner_id, new.id, what, change, coalesce(new.stock_level, 0), round(value, 4), (told ->> 'ref')::uuid,
      nullif(jsonb_strip_nulls(jsonb_build_object('batches', nullif(used, '[]'), 'left', left_over, 'known', known)), '{}')
    where tg_op = 'UPDATE';
  perform set_config('kirana.moved', jsonb_build_object('cost', round(-value, 4))::text, true);
  return new;
end;
$track$;
revoke all on function public.track_stock() from public, anon, authenticated;

drop trigger if exists track_stock on public.inventory;
create trigger track_stock before insert or update of stock_level, costed_qty, costed_value, tracked_since on public.inventory
  for each row execute function public.track_stock();

/* The first row of a new item. It can only be written once the item exists. */
create or replace function public.track_new_item()
returns trigger language plpgsql security definer set search_path = pg_catalog
as $$
begin
  insert into public.stock_moves (owner_id, inventory_id, kind, change, stock_after)
    values (new.owner_id, new.id, 'opening', coalesce(new.stock_level, 0), coalesce(new.stock_level, 0));
  return null;
end;
$$;
revoke all on function public.track_new_item() from public, anon, authenticated;
drop trigger if exists track_new_item on public.inventory;
create trigger track_new_item after insert on public.inventory for each row when (new.owner_id is not null) execute function public.track_new_item();

-- 3. The functions that move stock now say what they do -----------------------
-- Same rules as before. New: the cost and the batches go along, and goods past
-- their expiry date cannot be sold.

/* Saves one bill. p_payment is cash, upi or udhaar. */
create or replace function public.checkout_sale(
  p_owner_id uuid, p_items jsonb, p_payment text, p_customer_id uuid, p_request_id uuid
) returns jsonb language plpgsql security invoker set search_path = pg_catalog
as $checkout$
declare
  line record;
  product public.inventory%rowtype;
  buyer public.khatabook%rowtype;
  bill public.transactions%rowtype;
  lines jsonb := '[]';
  total numeric := 0;
  subtotal numeric;
  this_bill uuid := gen_random_uuid();
  repeated boolean := false;
begin
  if auth.uid() is null or p_owner_id is distinct from auth.uid() then
    raise exception 'Shop authentication required';
  end if;
  if p_request_id is null then raise exception 'Request id required'; end if;
  if p_payment is null or p_payment not in ('cash', 'upi', 'udhaar')
    or (p_payment = 'udhaar') <> (p_customer_id is not null) then
    raise exception 'Check payment type and customer';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Cart is empty';
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) x where case
      when x ->> 'inventory_id' is null or jsonb_typeof(x -> 'quantity') is distinct from 'number'
        or jsonb_typeof(x -> 'price_per_unit') is distinct from 'number' then true
      else (x ->> 'quantity')::numeric <= 0 or (x ->> 'quantity')::numeric <> round((x ->> 'quantity')::numeric, 3) end) then
    raise exception 'Check quantities and prices';
  end if;

  -- One sale at a time per shop. A repeated request waits here until the first
  -- one is finished, and bill numbers never repeat or skip.
  perform pg_advisory_xact_lock(hashtextextended('kirana sale ' || p_owner_id::text, 0));

  select * into bill from public.transactions where owner_id = p_owner_id and request_id = p_request_id;
  if found then
    if coalesce(bill.payment_method, 'udhaar') <> p_payment or bill.customer_id is distinct from p_customer_id
      or public.cart_key(bill.items) is distinct from public.cart_key(p_items) then
      raise exception 'Request already used for a different cart';
    end if;
    repeated := true;
  else
    if p_customer_id is not null then
      select * into buyer from public.khatabook where owner_id = p_owner_id and id = p_customer_id for update;
      if not found then raise exception 'Customer unavailable'; end if;
    end if;

    -- Always lock products in the same order, so two phones never block each other.
    for line in
      select x.inventory_id, sum(x.quantity) as qty, bool_and(x.quantity = trunc(x.quantity)) as whole,
        min(x.price_per_unit) as low, max(x.price_per_unit) as high, min(x.place) as place
      from rows from (jsonb_to_recordset(p_items) as (inventory_id uuid, quantity numeric, price_per_unit numeric))
        with ordinality as x (inventory_id, quantity, price_per_unit, place)
      group by x.inventory_id order by x.inventory_id
    loop
      select * into product from public.inventory where owner_id = p_owner_id and id = line.inventory_id for update;
      if not found then raise exception 'Product unavailable'; end if;
      if not line.whole and not public.is_loose_unit(product.unit_type) then
        raise exception 'Check quantities. This item is sold whole.';
      end if;
      if product.price_per_unit is distinct from line.low or line.low <> line.high
        or line.low < 0 or line.low <> round(line.low, 2) then
        raise exception 'Check price in Stock Manager and rebuild the cart';
      end if;
      if coalesce(product.stock_level, 0) < line.qty then raise exception 'Insufficient stock'; end if;
      if product.stock_level - public.expired_stock(product.id) < line.qty then raise exception 'Expired stock cannot be sold'; end if;
      subtotal := round(product.price_per_unit * line.qty, 2); -- each line to the nearest paisa
      total := total + subtotal;
      perform set_config('kirana.move', jsonb_build_object('kind', 'sale', 'ref', this_bill)::text, true);
      update public.inventory set stock_level = stock_level - line.qty, last_updated = now()
        where owner_id = p_owner_id and id = product.id;
      if not found then raise exception 'Stock update failed'; end if;
      -- What these goods cost the shop, kept with the bill for good. Empty when it is not known.
      lines := lines || jsonb_build_array(jsonb_build_object(
        'inventory_id', product.id, 'item_name', product.item_name, 'unit_type', product.unit_type,
        'quantity', trim_scale(line.qty), 'price_per_unit', product.price_per_unit, 'amount', subtotal, 'place', line.place,
        'cost', current_setting('kirana.moved')::jsonb -> 'cost'));
    end loop;
    select jsonb_agg(l - 'place' order by (l ->> 'place')::int) into lines from jsonb_array_elements(lines) l;

    if p_customer_id is not null then
      if coalesce(buyer.total_debt, 0) + total > coalesce(buyer.credit_limit, 2000) then
        raise exception 'Credit limit reached for this customer';
      end if;
      update public.khatabook set total_debt = coalesce(total_debt, 0) + total, last_transaction_at = now()
        where owner_id = p_owner_id and id = p_customer_id returning * into buyer;
      if not found then raise exception 'Customer update failed'; end if;
    end if;

    insert into public.transactions
      (id, owner_id, customer_id, items, total_amount, payment_status, payment_method, request_id, customer_name, balance_after, bill_no)
    values (this_bill, p_owner_id, p_customer_id, lines, total, case p_payment when 'udhaar' then 'pending' else 'paid' end,
      nullif(p_payment, 'udhaar'), p_request_id, buyer.customer_name, buyer.total_debt,
      (select coalesce(max(bill_no), 0) + 1 from public.transactions where owner_id = p_owner_id))
    returning * into bill;
  end if;

  return jsonb_build_object('ok', true, 'repeated', repeated, 'bill_id', bill.id, 'bill_no', bill.bill_no,
    'total', bill.total_amount, 'items', bill.items, 'created_at', bill.created_at);
end;
$checkout$;

/* Cancels a bill: stock comes back, udhaar goes down, and the bill stays on record. */
create or replace function public.cancel_sale(p_bill_id uuid)
returns jsonb language plpgsql security invoker set search_path = pg_catalog
as $cancel$
declare
  bill public.transactions%rowtype;
  buyer public.khatabook%rowtype;
  line record;
begin
  if auth.uid() is null then raise exception 'Shop authentication required'; end if;
  perform pg_advisory_xact_lock(hashtextextended('kirana sale ' || auth.uid()::text, 0));
  select * into bill from public.transactions where owner_id = auth.uid() and id = p_bill_id;
  if not found then raise exception 'Bill unavailable'; end if;
  if exists (select 1 from public.bill_cancellations where bill_id = bill.id) then
    return jsonb_build_object('ok', true, 'repeated', true);
  end if;

  if bill.payment_status = 'pending' then
    select * into buyer from public.khatabook where owner_id = auth.uid() and id = bill.customer_id for update;
    if not found then raise exception 'Customer unavailable'; end if;
    -- The customer has already paid part of it back, so money has to change hands first.
    if coalesce(buyer.total_debt, 0) < bill.total_amount then raise exception 'Balance is less than this bill'; end if;
    update public.khatabook set total_debt = total_debt - bill.total_amount
      where owner_id = auth.uid() and id = buyer.id;
  end if;

  for line in
    select (l ->> 'inventory_id')::uuid as id, sum((l ->> 'quantity')::numeric) as qty,
      case when count(*) = count(l ->> 'cost') then sum((l ->> 'cost')::numeric) end as cost
    from jsonb_array_elements(bill.items) l where l ->> 'inventory_id' is not null group by 1 order by 1
  loop
    perform set_config('kirana.move', jsonb_build_object('kind', 'cancel', 'ref', bill.id, 'cost', line.cost, 'batches',
      (select detail -> 'batches' from public.stock_moves where ref = bill.id and inventory_id = line.id and kind = 'sale' limit 1))::text, true);
    -- A product that was removed since then has nowhere to go back to.
    update public.inventory set stock_level = stock_level + line.qty, last_updated = now()
      where owner_id = auth.uid() and id = line.id;
  end loop;

  insert into public.bill_cancellations (bill_id, owner_id) values (bill.id, auth.uid());
  return jsonb_build_object('ok', true, 'repeated', false);
end;
$cancel$;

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
        paid numeric, free numeric, counted numeric, damaged numeric, amount numeric, cost numeric, read jsonb,
        expiry date, date_kind text, batch text, made_on date, mrp numeric))
      with ordinality as x (inventory_id, new_item, bill_text, bill_key, per_case,
        paid, free, counted, damaged, amount, cost, read, expiry, date_kind, batch, made_on, mrp, place)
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

    perform set_config('kirana.move', jsonb_build_object('kind', 'delivery', 'ref', saved.id, 'cost', line.cost, 'batch_in', case
      when line.expiry is not null or nullif(btrim(line.batch), '') is not null then jsonb_build_object('label', nullif(left(btrim(line.batch), 60), ''),
        'expiry', line.expiry, 'date_kind', coalesce(line.date_kind, 'expiry'), 'made_on', line.made_on, 'mrp', line.mrp) end)::text, true);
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
  came numeric;
  this_fix uuid := gen_random_uuid();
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

  -- Replacements are already paid for with the packs that did come. When none came, the whole cost arrives now.
  select line.counted - line.damaged + coalesce(sum(case when undoes is null then quantity else -quantity end), 0) into came
    from public.delivery_fixes where owner_id = me and line_id = line.id and kind = 'replaced';
  perform set_config('kirana.move', jsonb_build_object('kind', 'fix', 'ref', this_fix, 'cost', case
    when p_kind = 'credit' then -p_amount when line.cost is null then null when came > 0 then 0 else line.cost end)::text, true);
  if p_kind = 'credit' and line.cost is not null then
    update public.inventory set costed_value = costed_value where owner_id = me and id = line.inventory_id;
  elsif p_kind = 'replaced' then
    update public.inventory set stock_level = coalesce(stock_level, 0) + p_quantity, last_updated = now()
      where owner_id = me and id = line.inventory_id;
    if not found then raise exception 'Product unavailable'; end if;
  end if;
  insert into public.delivery_fixes (id, owner_id, line_id, kind, quantity, amount, request_id)
    values (this_fix, me, line.id, p_kind, p_quantity, p_amount, p_request_id) returning * into fix;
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
  moved public.stock_moves%rowtype;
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
  select * into moved from public.stock_moves where owner_id = me and ref = fix.id limit 1;
  perform set_config('kirana.move', jsonb_build_object('kind', 'fix', 'ref', fix.id, 'cost', case when fix.kind = 'credit' then -moved.cost else moved.cost end,
    'left', -(moved.detail ->> 'left')::numeric)::text, true);
  if fix.kind = 'credit' and moved.id is not null then
    update public.inventory set costed_value = costed_value where owner_id = me and id = line.inventory_id;
  elsif fix.kind = 'replaced' then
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
    -- What came in with this delivery goes out with it: its cost, and its batches.
    perform set_config('kirana.move', jsonb_build_object('kind', 'delivery', 'ref', p_delivery_id, 'cost', (
        select case when count(*) = count(cost) then sum(cost) end from public.stock_moves m where m.owner_id = me and m.inventory_id = line.id
          and (m.ref = p_delivery_id or m.ref in (select f.id from public.delivery_fixes f join public.delivery_lines l on l.id = f.line_id
            where l.delivery_id = p_delivery_id and l.inventory_id = line.id))),
      'delivery', p_delivery_id)::text, true);
    update public.inventory set stock_level = stock_level - line.qty, last_updated = now()
      where owner_id = me and id = line.id and stock_level >= line.qty;
    if not found then raise exception 'Some of it is already sold'; end if;
  end loop;

  insert into public.delivery_cancellations (delivery_id, owner_id) values (p_delivery_id, me);
  return jsonb_build_object('ok', true, 'repeated', false);
end;
$cancel$;

-- 4. Things only the owner can say --------------------------------------------

/* What the stock without a known cost was bought for, per pack or kg. */
create or replace function public.set_stock_cost(p_item uuid, p_unit_cost numeric)
returns jsonb language plpgsql security invoker set search_path = pg_catalog
as $cost$
begin
  if auth.uid() is null then raise exception 'Shop authentication required'; end if;
  if p_unit_cost is null or p_unit_cost <= 0 or p_unit_cost > 1000000 or p_unit_cost <> round(p_unit_cost, 2) then raise exception 'Check amount'; end if;
  perform 1 from public.inventory where owner_id = auth.uid() and id = p_item for update;
  if not found then raise exception 'Product unavailable'; end if;
  if not exists (select 1 from public.inventory where id = p_item and stock_level > costed_qty) then raise exception 'Cost already known'; end if;
  perform set_config('kirana.move', jsonb_build_object('kind', 'cost', 'cost', p_unit_cost)::text, true);
  update public.inventory set costed_value = costed_value where owner_id = auth.uid() and id = p_item;
  return jsonb_build_object('ok', true);
end;
$cost$;

/* Throws goods away: expired, damaged or lost. Stock goes down once, and the record stays. */
create or replace function public.write_off(p_item uuid, p_batch uuid, p_quantity numeric, p_reason text, p_request_id uuid)
returns jsonb language plpgsql security invoker set search_path = pg_catalog
as $off$
declare
  me uuid := auth.uid();
  product public.inventory%rowtype;
  before public.stock_moves%rowtype;
begin
  if me is null then raise exception 'Shop authentication required'; end if;
  if p_request_id is null then raise exception 'Request id required'; end if;
  if p_reason is null or p_reason not in ('expired', 'damaged', 'lost') then raise exception 'Check reason'; end if;
  select * into product from public.inventory where owner_id = me and id = p_item for update;
  if not found then raise exception 'Product unavailable'; end if;
  select * into before from public.stock_moves where owner_id = me and ref = p_request_id and kind = 'writeoff';
  if found then
    if before.inventory_id <> p_item or before.change <> -p_quantity then raise exception 'Request already used'; end if;
    return jsonb_build_object('ok', true, 'repeated', true);
  end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity <> round(p_quantity, case when public.is_loose_unit(product.unit_type) then 3 else 0 end)
    or p_quantity > product.stock_level then raise exception 'Check quantities'; end if;
  if p_batch is not null and not exists (select 1 from public.batches where id = p_batch and inventory_id = p_item and remaining >= p_quantity) then
    raise exception 'Check quantities';
  end if;
  perform set_config('kirana.move', jsonb_build_object('kind', 'writeoff', 'ref', p_request_id, 'batch', p_batch)::text, true);
  update public.inventory set stock_level = stock_level - p_quantity, last_updated = now() where owner_id = me and id = p_item;
  return jsonb_build_object('ok', true, 'repeated', false);
end;
$off$;

/* A date for goods that are already in the shop. Never more than the stock without a date. */
create or replace function public.add_batch(p_item uuid, p_quantity numeric, p_expiry date, p_kind text, p_label text, p_made_on date, p_mrp numeric)
returns jsonb language plpgsql security definer set search_path = pg_catalog
as $batch$
declare
  product public.inventory%rowtype;
  made uuid;
begin
  if auth.uid() is null then raise exception 'Shop authentication required'; end if;
  select * into product from public.inventory where owner_id = auth.uid() and id = p_item for update;
  if not found then raise exception 'Product unavailable'; end if;
  if p_expiry is null or p_kind is null or p_kind not in ('expiry', 'best_before') or p_made_on > p_expiry then raise exception 'Check date'; end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity <> round(p_quantity, case when public.is_loose_unit(product.unit_type) then 3 else 0 end)
    or p_quantity > product.stock_level - (select coalesce(sum(remaining), 0) from public.batches where inventory_id = p_item) then
    raise exception 'Check quantities';
  end if;
  insert into public.batches (owner_id, inventory_id, label, expiry, date_kind, made_on, mrp, received, remaining)
    values (auth.uid(), p_item, nullif(left(btrim(p_label), 60), ''), p_expiry, p_kind, p_made_on, p_mrp, p_quantity, p_quantity) returning id into made;
  return jsonb_build_object('ok', true, 'batch_id', made);
end;
$batch$;

/* The owner counted what is really left of one batch. Stock itself does not change here. */
create or replace function public.correct_batch(p_batch uuid, p_remaining numeric)
returns jsonb language plpgsql security definer set search_path = pg_catalog
as $batch$
declare
  this public.batches%rowtype;
  product public.inventory%rowtype;
begin
  if auth.uid() is null then raise exception 'Shop authentication required'; end if;
  select * into this from public.batches where owner_id = auth.uid() and id = p_batch;
  if not found then raise exception 'Batch unavailable'; end if;
  select * into product from public.inventory where owner_id = auth.uid() and id = this.inventory_id for update;
  if p_remaining is null or p_remaining < 0 or p_remaining > this.received
    or p_remaining <> round(p_remaining, case when public.is_loose_unit(product.unit_type) then 3 else 0 end)
    or p_remaining > product.stock_level - (select coalesce(sum(remaining), 0) from public.batches where inventory_id = product.id and id <> p_batch) then
    raise exception 'Check quantities';
  end if;
  update public.batches set remaining = p_remaining where id = p_batch;
  return jsonb_build_object('ok', true);
end;
$batch$;
revoke all on function public.add_batch(uuid, numeric, date, text, text, date, numeric), public.correct_batch(uuid, numeric) from public, anon;
grant execute on function public.add_batch(uuid, numeric, date, text, text, date, numeric), public.correct_batch(uuid, numeric) to authenticated;

-- 5. Totals, worked out here so that no screen adds up a whole shop --------------
-- Each gives one JSON value, because the data API cuts lists off after 1000 rows.

/* What was sold, per item and day in India. Cancelled bills do not count. */
create or replace function public.daily_sales(p_from date)
returns jsonb language sql stable security invoker set search_path = pg_catalog
as $$
  with bills as (
    select t.id, (t.created_at at time zone 'Asia/Kolkata')::date as day, t.items from public.transactions t
    where t.owner_id = auth.uid() and t.created_at >= (p_from::timestamp at time zone 'Asia/Kolkata')
      and not exists (select 1 from public.bill_cancellations c where c.bill_id = t.id)
  ), sold as (
    select l ->> 'inventory_id' as item, b.day, sum((l ->> 'quantity')::numeric) as qty
    from bills b cross join lateral jsonb_array_elements(b.items) l where l ->> 'inventory_id' is not null group by 1, 2
  ), items as (
    select item, jsonb_agg(jsonb_build_array(day, trim_scale(qty)) order by day) as days from sold group by item
  )
  select jsonb_build_object(
    'open_days', (select coalesce(jsonb_agg(day order by day), '[]') from (select distinct day from bills) d),
    'items', (select coalesce(jsonb_object_agg(item, days), '{}') from items))
$$;

/* When each item was not in the shop at all, so no sales do not mean no demand. */
create or replace function public.empty_periods(p_from timestamptz)
returns jsonb language sql stable security invoker set search_path = pg_catalog
as $$
  with steps as (
    select inventory_id, stock_after, created_at, lead(created_at) over (partition by inventory_id order by id) as until
    from public.stock_moves where owner_id = auth.uid() and created_at >= p_from - interval '60 days'
  )
  select coalesce(jsonb_agg(jsonb_build_array(inventory_id, created_at, until)), '[]') from steps
  where stock_after <= 0 and coalesce(until, now()) >= p_from and coalesce(until, now()) - created_at > interval '10 minutes'
$$;

/* Sales, what they cost, and money that came in between two moments. Unknown costs are counted apart, never guessed. */
create or replace function public.money_facts(p_from timestamptz, p_to timestamptz)
returns jsonb language sql stable security invoker set search_path = pg_catalog
as $$
  with bills as (
    select t.* from public.transactions t where t.owner_id = auth.uid() and t.created_at >= p_from and t.created_at < p_to
      and not exists (select 1 from public.bill_cancellations c where c.bill_id = t.id)
  ), lines as (
    select (l ->> 'amount')::numeric as amount, (l ->> 'cost')::numeric as cost from bills b cross join lateral jsonb_array_elements(b.items) l
  ), paid as (
    select method, sum(case when undoes is null then amount else -amount end) as amount from public.khata_payments
    where owner_id = auth.uid() and created_at >= p_from and created_at < p_to group by method
  ), moves as (
    select kind, change, cost, (detail ->> 'left')::numeric as spare, (detail ->> 'known')::numeric as known from public.stock_moves
    where owner_id = auth.uid() and created_at >= p_from and created_at < p_to and kind <> 'opening'
  )
  select jsonb_build_object(
    'bills', (select count(*) from bills), 'sales', (select coalesce(sum(total_amount), 0) from bills),
    'cash', (select coalesce(sum(total_amount) filter (where payment_status = 'paid' and coalesce(payment_method, 'cash') = 'cash'), 0) from bills),
    'upi', (select coalesce(sum(total_amount) filter (where payment_method = 'upi'), 0) from bills),
    'udhaar', (select coalesce(sum(total_amount) filter (where payment_status = 'pending'), 0) from bills),
    'costed_sales', (select coalesce(sum(amount) filter (where cost is not null), 0) from lines),
    'cost', (select coalesce(sum(cost), 0) from lines),
    'cost_in_uncosted', (select coalesce(sum(known) filter (where kind = 'sale'), 0) from moves), -- part of the goods below did have a cost
    -- Everything else that was sold, also on old bills that do not list what each line cost the buyer.
    'uncosted_sales', (select coalesce(sum(total_amount), 0) from bills) - (select coalesce(sum(amount) filter (where cost is not null), 0) from lines),
    'paid_back_cash', (select coalesce(sum(amount) filter (where method = 'cash'), 0) from paid),
    'paid_back_upi', (select coalesce(sum(amount) filter (where method = 'upi'), 0) from paid),
    'supplier_credit', (select coalesce(-sum(spare) filter (where kind = 'fix' and change = 0), 0) from moves),
    'written_off', (select coalesce(-sum(cost) filter (where kind = 'writeoff'), 0) from moves),
    'written_off_unknown', (select count(*) filter (where kind = 'writeoff' and cost is null) from moves),
    'counted_short', (select coalesce(-sum(cost) filter (where kind = 'count' and change < 0), 0) from moves))
$$;

/* For each item in stock: when it last sold and last came in, and since when that is known. */
create or replace function public.stock_facts()
returns jsonb language sql stable security invoker set search_path = pg_catalog
as $$
  with sold as (
    select l ->> 'inventory_id' as item, max(t.created_at) as at from public.transactions t cross join lateral jsonb_array_elements(t.items) l
    where t.owner_id = auth.uid() and not exists (select 1 from public.bill_cancellations c where c.bill_id = t.id) group by 1
  ), came as (
    select l.inventory_id, max(l.created_at) as at, min(l.created_at) as first from public.delivery_lines l where l.owner_id = auth.uid()
      and not exists (select 1 from public.delivery_cancellations c where c.delivery_id = l.delivery_id) group by 1
  )
  select coalesce(jsonb_object_agg(i.id, jsonb_build_object('sold', sold.at, 'came', came.at, 'first', came.first, 'since', i.tracked_since,
    'costed', trim_scale(i.costed_qty), 'worth', i.costed_value)), '{}')
  from public.inventory i left join sold on sold.item = i.id::text left join came on came.inventory_id = i.id where i.owner_id = auth.uid()
$$;

commit;
