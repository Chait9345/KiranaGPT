-- Takes 0006 back out. Bills stay. Bill numbers, udhaar payments, cancellations
-- and shop details are lost, so export those tables first. Customer balances
-- already include the payments and stay as they are.
--
-- Stops if any stock has grams or ml, because whole numbers cannot hold them.

begin;
set local lock_timeout = '3s';

do $$
begin
  if exists (select 1 from public.inventory where stock_level <> trunc(stock_level)) then
    raise exception 'Some stock has grams or ml. Round it by hand first.';
  end if;
end;
$$;

drop function if exists public.record_payment(uuid, numeric, text, uuid);
drop function if exists public.undo_payment(uuid);
drop function if exists public.cancel_sale(uuid);
drop function if exists public.checkout_sale(uuid, jsonb, text, uuid, uuid);
drop function if exists public.cart_key(jsonb);
drop function if exists public.is_loose_unit(text);
drop table if exists public.shops;
drop table if exists public.khata_payments;
drop table if exists public.bill_cancellations;

drop index if exists public.transactions_owner_bill_no_idx;
drop index if exists public.transactions_owner_request_idx;
drop index if exists public.transactions_owner_created_idx;
drop index if exists public.transactions_customer_idx;
alter table public.transactions
  drop column if exists bill_no, drop column if exists payment_method, drop column if exists request_id,
  drop column if exists customer_name, drop column if exists balance_after;
grant update, delete, truncate on public.transactions to anon, authenticated;

alter table public.inventory drop constraint if exists inventory_stock_not_negative;
alter table public.inventory alter column stock_level type integer;
update storage.buckets set public = true where id = 'receipts';

commit;

-- Now run supabase/migrations/0005_checkout_live_schema.sql again. It puts the
-- previous checkout_sale function back.
