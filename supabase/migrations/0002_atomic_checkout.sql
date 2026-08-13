-- Fix: checkoutPos() and recordSale() in the app previously read stock
-- and debt values, computed a new value in JS, then wrote it back in a
-- separate call. Two concurrent checkouts of the same item can both
-- read the same stock number and both succeed, overselling stock. A
-- cart with 5 items that fails validation on item 3 also left items
-- 1-2 already committed with no rollback, corrupting the ledger.
--
-- This function does the whole checkout (stock check, decrement,
-- transaction insert, debt update) as ONE atomic database transaction
-- with row locks (`for update`), so concurrent checkouts serialize
-- correctly and any failure rolls back everything, not just some of it.
--
-- Run this in Supabase Dashboard -> SQL Editor -> New query -> Run,
-- AFTER running 0001_transactions_rls.sql.

create or replace function public.checkout_sale(
  p_owner_id uuid,
  p_items jsonb, -- [{ inventory_id, item_name, quantity, price_per_unit }, ...]
  p_payment_status text,
  p_customer_id uuid
)
returns jsonb
language plpgsql
security invoker
as $$
declare
  v_item jsonb;
  v_inventory_id uuid;
  v_quantity numeric;
  v_price numeric;
  v_item_name text;
  v_current_stock numeric;
  v_total numeric := 0;
  v_current_debt numeric;
  v_credit_limit numeric;
begin
  if p_payment_status not in ('paid', 'pending') then
    raise exception 'Invalid payment_status';
  end if;

  if p_payment_status = 'pending' and p_customer_id is null then
    raise exception 'Customer required for Udhaar';
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Cart is empty';
  end if;

  -- Compute total up front.
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_quantity := (v_item->>'quantity')::numeric;
    v_price := coalesce((v_item->>'price_per_unit')::numeric, 0);
    if v_quantity is null or v_quantity <= 0 then
      raise exception 'Invalid quantity';
    end if;
    v_total := v_total + (v_price * v_quantity);
  end loop;

  -- Lock + validate the customer's credit limit before touching stock.
  if p_payment_status = 'pending' then
    select total_debt, coalesce(credit_limit, 2000)
      into v_current_debt, v_credit_limit
    from public.khatabook
    where id = p_customer_id and owner_id = p_owner_id
    for update;

    if not found then
      raise exception 'Customer not found';
    end if;

    if coalesce(v_current_debt, 0) + v_total > v_credit_limit then
      raise exception 'Credit limit reached for this customer';
    end if;
  end if;

  -- Lock, validate, and decrement each inventory row.
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_inventory_id := (v_item->>'inventory_id')::uuid;
    v_quantity := (v_item->>'quantity')::numeric;
    v_price := coalesce((v_item->>'price_per_unit')::numeric, 0);
    v_item_name := coalesce(v_item->>'item_name', '');

    select stock_level into v_current_stock
    from public.inventory
    where id = v_inventory_id and owner_id = p_owner_id
    for update;

    if not found then
      raise exception 'Inventory item not found: %', v_item_name;
    end if;

    if v_current_stock < v_quantity then
      raise exception 'Insufficient stock for %', v_item_name;
    end if;

    update public.inventory
    set stock_level = stock_level - v_quantity
    where id = v_inventory_id and owner_id = p_owner_id;

    insert into public.transactions
      (owner_id, inventory_id, customer_id, item_name, quantity, amount, payment_status)
    values
      (p_owner_id, v_inventory_id, p_customer_id, v_item_name, v_quantity, v_price * v_quantity, p_payment_status);
  end loop;

  if p_payment_status = 'pending' then
    update public.khatabook
    set total_debt = coalesce(total_debt, 0) + v_total
    where id = p_customer_id and owner_id = p_owner_id;
  end if;

  return jsonb_build_object('ok', true, 'total', v_total);
end;
$$;

grant execute on function public.checkout_sale(uuid, jsonb, text, uuid) to authenticated;
