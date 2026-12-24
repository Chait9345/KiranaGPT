# Phase 1 • Catalog reads and customer edits

## Live database findings

The inspected schema has inventory.last_updated and inventory.barcode. Stock is int4. The ledger had last_transaction_at but lacked updated_at. Both POS queries ordered by updated_at, then treated query errors as empty data. The enabled update_khatabook_modtime trigger calls update_modified_column() which assigns NEW.updated_at. The old decay RPC also referenced updated_at and would subtract 10 on qualifying records during page visits. All three shop tables had owner-based RLS enabled.

Migration 0004 was applied via the SQL editor on 24 December 2026. It adds a separate nullable edit timestamp with no historical backfill. The trigger now works without changing transaction time. Legacy decay calls return without writing. The new app no longer calls the RPC. This is an incremental migration for an existing project. The SQL editor does not automatically establish matching CLI migration history. Reconcile history before running any automated migration pipeline.

## Rollout and rollback

Keep owner policies unchanged. Verify the preview against the intended project and a disposable signed-in shop. Check stock, exact barcode, duplicate product names, a customer with no phone, draft retention after invalid input, and a second authorised test owner. Existing stock and ledger list screens still paginate locally. POS handles server search and cursor pages.

To roll back app changes, revert the branch commit. Keep the additive timestamp and inert legacy function in place for older clients. Dropping the column would break the active trigger and lose edit history. Do not restore automatic score decay without a separately reviewed business rule.

## Checkout

Correction: this page first said the database had no `checkout_sale`. It did exist, but wrote one row per product into columns that `transactions` does not have (`column "inventory_id" of relation "transactions" does not exist`). It was replaced on 24 December 2026 at 17:19 IST. That version is now migration 0005, with tests in `tests/db/checkout.test.mjs`.

## Checks

See the Tests section of the README. Lint runs again: `eslint-config-next` needs ESLint 9.
