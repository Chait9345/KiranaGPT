-- Bill numbers, no double bills, loose goods (0.250 kg), udhaar payments,
-- undoing mistakes, and the shop's own details for receipts.
--
-- Only adds. No row is removed or merged. Old rows get values only in columns
-- that are new here: bill numbers in date order, "cash" on paid bills (the only
-- button there was), and the customer's name on udhaar bills (found by id).
--
-- The old checkout_sale call keeps working, so a phone that already has the app
-- open can finish its sale.
--
-- To go back: supabase/rollback/0006.sql

begin;
set local lock_timeout = '3s';

-- 1. Loose goods ----------------------------------------------------------

alter table public.inventory alter column stock_level type numeric(12,3);
alter table public.inventory drop constraint if exists inventory_stock_not_negative;
alter table public.inventory add constraint inventory_stock_not_negative check (stock_level >= 0);

-- Sold by weight or volume, so a quantity may have grams or ml. Everything else
-- is sold whole. The app has the same list in src/lib/quantity.ts.
create or replace function public.is_loose_unit(p_unit text)
returns boolean language sql immutable parallel safe set search_path = pg_catalog
as $$
  select lower(btrim(coalesce(p_unit, ''))) = any (array[
    'kg', 'kgs', 'kilo', 'kilogram', 'kilograms', 'l', 'lt', 'ltr', 'litre', 'litres', 'liter', 'liters',
    'किलो', 'किग्रा', 'लीटर'])
$$;

-- 2. Bills ----------------------------------------------------------------

alter table public.transactions
  add column if not exists bill_no bigint,
  add column if not exists payment_method text check (payment_method in ('cash', 'upi')), -- empty on udhaar
  add column if not exists request_id uuid,
  add column if not exists customer_name text,
  add column if not exists balance_after numeric(12,2);

with numbered as (
  select id, row_number() over (partition by owner_id order by created_at, id) as n
  from public.transactions t
  where not exists (select 1 from public.transactions x where x.owner_id = t.owner_id and x.bill_no is not null)
)
update public.transactions t set bill_no = numbered.n from numbered where numbered.id = t.id;

update public.transactions set payment_method = 'cash' where payment_status = 'paid' and payment_method is null;

update public.transactions t set customer_name = k.customer_name
from public.khatabook k where k.id = t.customer_id and t.customer_name is null;

create unique index if not exists transactions_owner_bill_no_idx on public.transactions (owner_id, bill_no);
create unique index if not exists transactions_owner_request_idx on public.transactions (owner_id, request_id);
create index if not exists transactions_owner_created_idx on public.transactions (owner_id, created_at desc);
create index if not exists transactions_customer_idx on public.transactions (customer_id, created_at desc) where customer_id is not null;

-- A saved bill is never edited or deleted from the app. A mistake is cancelled
-- with a linked record instead.
revoke update, delete, truncate on public.transactions from anon, authenticated;

create table if not exists public.bill_cancellations (
  bill_id uuid primary key references public.transactions (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.bill_cancellations enable row level security;
drop policy if exists "Owners cancel their own bills" on public.bill_cancellations;
create policy "Owners cancel their own bills" on public.bill_cancellations
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
revoke all on public.bill_cancellations from anon;
revoke update, delete, truncate on public.bill_cancellations from authenticated;

/* Two carts are the same when they hold the same items, amounts and prices. */
create or replace function public.cart_key(p_items jsonb)
returns text language sql immutable set search_path = pg_catalog
as $$
  select string_agg(id || ' x' || qty || ' @' || price, ', ' order by id) from (
    select x ->> 'inventory_id' as id,
      trim_scale(sum((x ->> 'quantity')::numeric))::text as qty,
      trim_scale(min((x ->> 'price_per_unit')::numeric))::text as price
    from jsonb_array_elements(p_items) x group by 1) lines
$$;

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

-- For phones that still have the previous version of the app open.
create or replace function public.checkout_sale(
  p_owner_id uuid, p_items jsonb, p_payment_status text, p_customer_id uuid
) returns jsonb language sql security invoker set search_path = pg_catalog
as $$
  select public.checkout_sale(p_owner_id, p_items,
    case p_payment_status when 'paid' then 'cash' when 'pending' then 'udhaar' end, p_customer_id, gen_random_uuid())
$$;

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

-- 3. Udhaar payments --------------------------------------------------------

create table if not exists public.khata_payments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  customer_id uuid references public.khatabook (id) on delete set null,
  customer_name text not null,
  amount numeric(12,2) not null check (amount > 0),
  method text not null check (method in ('cash', 'upi')),
  balance_after numeric(12,2) not null,
  request_id uuid not null,
  undoes uuid references public.khata_payments (id) on delete cascade,
  created_at timestamptz not null default now()
);
create unique index if not exists khata_payments_owner_request_idx on public.khata_payments (owner_id, request_id);
create unique index if not exists khata_payments_undoes_idx on public.khata_payments (undoes) where undoes is not null;
create index if not exists khata_payments_customer_idx on public.khata_payments (customer_id, created_at desc);
create index if not exists khata_payments_owner_created_idx on public.khata_payments (owner_id, created_at desc);
alter table public.khata_payments enable row level security;
drop policy if exists "Owners keep their own payments" on public.khata_payments;
create policy "Owners keep their own payments" on public.khata_payments
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
revoke all on public.khata_payments from anon;
revoke update, delete, truncate on public.khata_payments from authenticated;

create or replace function public.record_payment(p_customer_id uuid, p_amount numeric, p_method text, p_request_id uuid)
returns jsonb language plpgsql security invoker set search_path = pg_catalog
as $payment$
declare
  buyer public.khatabook%rowtype;
  entry public.khata_payments%rowtype;
begin
  if auth.uid() is null then raise exception 'Shop authentication required'; end if;
  if p_request_id is null then raise exception 'Request id required'; end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then raise exception 'Check amount'; end if;
  if p_method is null or p_method not in ('cash', 'upi') then raise exception 'Check payment method'; end if;

  -- The lock makes a repeated request wait, then find the payment already saved.
  select * into buyer from public.khatabook where owner_id = auth.uid() and id = p_customer_id for update;
  if not found then raise exception 'Customer unavailable'; end if;

  select * into entry from public.khata_payments where owner_id = auth.uid() and request_id = p_request_id;
  if found then
    if entry.customer_id is distinct from p_customer_id or entry.amount <> p_amount or entry.undoes is not null then
      raise exception 'Request already used';
    end if;
  else
    if p_amount > coalesce(buyer.total_debt, 0) then raise exception 'Payment is more than the balance'; end if;
    update public.khatabook set total_debt = total_debt - p_amount, last_transaction_at = now()
      where owner_id = auth.uid() and id = buyer.id returning * into buyer;
    insert into public.khata_payments (owner_id, customer_id, customer_name, amount, method, balance_after, request_id)
      values (auth.uid(), buyer.id, buyer.customer_name, p_amount, p_method, buyer.total_debt, p_request_id)
      returning * into entry;
  end if;
  return jsonb_build_object('ok', true, 'payment_id', entry.id, 'amount', entry.amount, 'balance', entry.balance_after);
end;
$payment$;

/* Takes back a payment typed by mistake. Both entries stay on record. */
create or replace function public.undo_payment(p_payment_id uuid)
returns jsonb language plpgsql security invoker set search_path = pg_catalog
as $undo$
declare
  original public.khata_payments%rowtype;
  buyer public.khatabook%rowtype;
begin
  if auth.uid() is null then raise exception 'Shop authentication required'; end if;
  select * into original from public.khata_payments where owner_id = auth.uid() and id = p_payment_id and undoes is null;
  if not found then raise exception 'Payment unavailable'; end if;
  select * into buyer from public.khatabook where owner_id = auth.uid() and id = original.customer_id for update;
  if not found then raise exception 'Customer unavailable'; end if;
  if exists (select 1 from public.khata_payments where undoes = original.id) then
    return jsonb_build_object('ok', true, 'repeated', true, 'balance', buyer.total_debt);
  end if;
  update public.khatabook set total_debt = coalesce(total_debt, 0) + original.amount
    where owner_id = auth.uid() and id = buyer.id returning * into buyer;
  insert into public.khata_payments (owner_id, customer_id, customer_name, amount, method, balance_after, request_id, undoes)
    values (auth.uid(), buyer.id, buyer.customer_name, original.amount, original.method, buyer.total_debt, gen_random_uuid(), original.id);
  return jsonb_build_object('ok', true, 'repeated', false, 'balance', buyer.total_debt);
end;
$undo$;

-- 4. The shop's own details, printed on receipts ---------------------------

create table if not exists public.shops (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  address text check (char_length(address) <= 200),
  phone text check (char_length(phone) <= 20),
  upi_id text check (char_length(upi_id) <= 100),
  updated_at timestamptz not null default now()
);
alter table public.shops enable row level security;
drop policy if exists "Owners keep their own shop details" on public.shops;
create policy "Owners keep their own shop details" on public.shops
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
revoke all on public.shops from anon;

-- 5. Receipts are made on the phone now. The old folder was public and is empty.

update storage.buckets set public = false where id = 'receipts';

commit;
