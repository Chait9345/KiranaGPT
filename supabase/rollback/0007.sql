-- Takes 0007 back out. Stock stays exactly as it is, including everything that was
-- received. The record of deliveries, missing packs and suppliers' names for
-- your products is lost, so export those tables first.

begin;
set local lock_timeout = '3s';

drop function if exists public.cancel_delivery(uuid);
drop function if exists public.undo_delivery_fix(uuid);
drop function if exists public.fix_delivery_line(uuid, text, numeric, numeric, uuid);
drop function if exists public.save_delivery(jsonb, jsonb, uuid);
drop table if exists public.supplier_items;
drop table if exists public.delivery_cancellations;
drop table if exists public.delivery_fixes;
drop table if exists public.delivery_lines;
drop table if exists public.deliveries;
drop table if exists public.suppliers;

commit;
