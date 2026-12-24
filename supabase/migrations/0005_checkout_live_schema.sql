-- Checkout that matches the real `transactions` table (one row per bill, lines
-- in `items`). 0002 wrote one row per product into columns that do not exist.
--
-- Applied to the KiranaGPT project through the SQL editor on 24 December 2026
-- at 17:19 IST. Recorded here unchanged so the repo and the database agree.
--
-- Prices, names and stock come from the database. The price sent by the phone
-- is only compared, so a stale cart is refused instead of billed wrongly.
-- Any failure raises an exception, which undoes stock, debt and bill together.

begin;
set local lock_timeout = '3s';

create or replace function public.checkout_sale(
  p_owner_id uuid, p_items jsonb, p_payment_status text, p_customer_id uuid
) returns jsonb language plpgsql security invoker set search_path = pg_catalog
as $checkout$
declare
  line record;
  product public.inventory%rowtype;
  buyer public.khatabook%rowtype;
  lines jsonb := '[]';
  total numeric := 0;
  subtotal numeric;
  bill uuid;
begin
  if auth.uid() is null or p_owner_id is distinct from auth.uid() then
    raise exception 'Shop authentication required';
  end if;
  if p_payment_status is null or p_payment_status not in ('paid','pending')
    or (p_payment_status = 'pending') <> (p_customer_id is not null) then
    raise exception 'Check payment type and customer';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Cart is empty';
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) x
     where x->>'inventory_id' is null or jsonb_typeof(x->'quantity') is distinct from 'number'
       or (x->>'quantity')::numeric <= 0 or (x->>'quantity')::numeric <> trunc((x->>'quantity')::numeric)
       or jsonb_typeof(x->'price_per_unit') is distinct from 'number') then
    raise exception 'Check quantities and prices. Stock uses whole units.';
  end if;
  if p_customer_id is not null then
    select * into buyer from public.khatabook where owner_id=p_owner_id and id=p_customer_id for update;
    if not found then raise exception 'Customer unavailable'; end if;
  end if;
  for line in
    select inventory_id, sum(quantity) as qty, min(price_per_unit) as low, max(price_per_unit) as high
    from jsonb_to_recordset(p_items) as x(inventory_id uuid,quantity numeric,price_per_unit numeric)
    group by inventory_id order by inventory_id
  loop
    select * into product from public.inventory where owner_id=p_owner_id and id=line.inventory_id for update;
    if not found then raise exception 'Product unavailable'; end if;
    if product.price_per_unit is distinct from line.low or line.low <> line.high
      or line.low < 0 or line.low <> round(line.low,2) then
      raise exception 'Check price in Stock Manager and rebuild the cart';
    end if;
    if coalesce(product.stock_level,0) < line.qty then raise exception 'Insufficient stock'; end if;
    subtotal := round(product.price_per_unit * line.qty,2);
    total := total + subtotal;
    lines := lines || jsonb_build_array(jsonb_build_object(
      'inventory_id', product.id, 'item_name', product.item_name, 'unit_type', product.unit_type,
      'quantity', line.qty, 'price_per_unit', product.price_per_unit, 'amount', subtotal));
    update public.inventory set stock_level=stock_level-line.qty::integer, last_updated=now()
      where owner_id=p_owner_id and id=product.id;
    if not found then raise exception 'Stock update failed'; end if;
  end loop;
  if p_customer_id is not null then
    if coalesce(buyer.total_debt,0)+total > coalesce(buyer.credit_limit,2000) then
      raise exception 'Credit limit reached for this customer';
    end if;
    update public.khatabook set total_debt=coalesce(total_debt,0)+total, last_transaction_at=now()
      where owner_id=p_owner_id and id=p_customer_id;
    if not found then raise exception 'Customer update failed'; end if;
  end if;
  insert into public.transactions(owner_id,customer_id,items,total_amount,payment_status)
    values(p_owner_id,p_customer_id,lines,total,p_payment_status) returning id into bill;
  return jsonb_build_object('ok',true,'total',total,'bill_id',bill,'items',lines);
end;
$checkout$;

commit;
