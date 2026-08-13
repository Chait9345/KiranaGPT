-- Fix: `transactions` table currently has Row Level Security DISABLED,
-- meaning any request with the anon key can read/write every shop's
-- sales, customer links, and payment data via the Supabase Data API.
--
-- Run this in Supabase Dashboard -> SQL Editor -> New query -> Run.
-- (Project: KiranaGPT / amabvbzcadsvfpyvxslt)

alter table public.transactions enable row level security;

-- Match the pattern already used on inventory/khatabook: owners can
-- fully manage (select/insert/update/delete) only their own rows.
create policy "Owners can see their own transactions"
  on public.transactions
  for all
  to public
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- Sanity check after running: this should show RLS enabled with the
-- policy above listed, and "transactions" should say ROW LEVEL SECURITY
-- ENABLED in Database -> Tables.
