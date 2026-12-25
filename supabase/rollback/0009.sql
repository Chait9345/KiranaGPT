-- Takes 0009 back out. Stock, bills and money stay as they are. Saved plans and
-- buying settings are lost.
begin;
drop table if exists public.purchase_plans, public.demand_events, public.item_plans, public.plan_settings;
commit;
