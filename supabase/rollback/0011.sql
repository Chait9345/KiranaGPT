-- Takes 0011 back out. Bills stay, also cash bills with a customer's name. The yes to
-- offers, cash counts, city, monthly costs and kept AI answers are lost.
begin;
drop table if exists public.cash_counts, public.ai_notes;
alter table public.khatabook drop column if exists offers_since;
alter table public.shops drop column if exists city, drop column if exists latitude, drop column if exists longitude;
alter table public.plan_settings drop column if exists monthly_costs;
alter table public.item_plans drop column if exists typical_guess;
delete from public.ai_calls where feature in ('festival', 'guess');
alter table public.ai_calls drop constraint if exists ai_calls_feature_check;
alter table public.ai_calls add constraint ai_calls_feature_check check (feature in ('bill', 'match', 'assistant', 'task', 'voice', 'dimaag'));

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
commit;
