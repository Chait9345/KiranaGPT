-- Adds a barcode column so the barcode scanner (built in
-- BarcodeScannerModal.tsx but previously never wired up anywhere) has
-- something real to look items up against, both when adding new stock
-- and when scanning at the POS to add an item to the cart.

alter table public.inventory
  add column if not exists barcode text;

create index if not exists inventory_owner_barcode_idx
  on public.inventory (owner_id, barcode)
  where barcode is not null;
