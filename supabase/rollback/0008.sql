-- Takes 0008 back out. Bills, stock, deliveries and udhaar stay as they are.
-- The record of stock changes, costs and batches is lost, so save a copy first
-- if anyone has used it. Costs already written on bills stay there and do no harm.

begin;
set local lock_timeout = '3s';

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
      subtotal := round(product.price_per_unit * line.qty, 2); -- each line to the nearest paisa
      total := total + subtotal;
      lines := lines || jsonb_build_array(jsonb_build_object(
        'inventory_id', product.id, 'item_name', product.item_name, 'unit_type', product.unit_type,
        'quantity', trim_scale(line.qty), 'price_per_unit', product.price_per_unit, 'amount', subtotal, 'place', line.place));
      update public.inventory set stock_level = stock_level - line.qty, last_updated = now()
        where owner_id = p_owner_id and id = product.id;
      if not found then raise exception 'Stock update failed'; end if;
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
      (owner_id, customer_id, items, total_amount, payment_status, payment_method, request_id, customer_name, balance_after, bill_no)
    values (p_owner_id, p_customer_id, lines, total, case p_payment when 'udhaar' then 'pending' else 'paid' end,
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
    select (l ->> 'inventory_id')::uuid as id, sum((l ->> 'quantity')::numeric) as qty
    from jsonb_array_elements(bill.items) l where l ->> 'inventory_id' is not null group by 1 order by 1
  loop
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

drop trigger if exists track_stock on public.inventory;
drop trigger if exists track_new_item on public.inventory;
drop function if exists public.track_stock();
drop function if exists public.track_new_item();
drop function if exists public.write_off(uuid, uuid, numeric, text, uuid);
drop function if exists public.set_stock_cost(uuid, numeric);
drop function if exists public.add_batch(uuid, numeric, date, text, text, date, numeric);
drop function if exists public.correct_batch(uuid, numeric);
drop function if exists public.daily_sales(date);
drop function if exists public.empty_periods(timestamptz);
drop function if exists public.money_facts(timestamptz, timestamptz);
drop function if exists public.stock_facts();
drop table if exists public.stock_moves, public.batches;
drop function if exists public.expired_stock(uuid);
alter table public.inventory drop column if exists costed_qty, drop column if exists costed_value, drop column if exists tracked_since;

commit;
