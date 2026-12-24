# Phase 1 • Catalog reads and customer edits

## Live database findings

The inspected schema has inventory.last_updated and inventory.barcode. Stock is int4. The ledger had last_transaction_at but lacked updated_at. Both POS queries ordered by updated_at, then treated query errors as empty data. The enabled update_khatabook_modtime trigger calls update_modified_column() which assigns NEW.updated_at. The old decay RPC also referenced updated_at and would subtract 10 on qualifying records during page visits. All three shop tables had owner-based RLS enabled.

Migration 0004 was applied via the SQL editor on 24 December 2026. It adds a separate nullable edit timestamp with no historical backfill. The trigger now works without changing transaction time. Legacy decay calls return without writing. The new app no longer calls the RPC. This is an incremental migration for an existing project. The SQL editor does not automatically establish matching CLI migration history. Reconcile history before running any automated migration pipeline.

## Rollout and rollback

Keep owner policies unchanged. Verify the preview against the intended project and a disposable signed-in shop. Check stock, exact barcode, duplicate product names, a customer with no phone, draft retention after invalid input, and a second authorised test owner. Existing stock and ledger list screens still paginate locally. POS handles server search and cursor pages.

To roll back app changes, revert the branch commit. Keep the additive timestamp and inert legacy function in place for older clients. Dropping the column would break the active trigger and lose edit history. Do not restore automatic score decay without a separately reviewed business rule.

## Checkout is a separate migration

The inspected database has transactions.items JSONB and total_amount, and no public.checkout_sale. The checked-in 0002 RPC expects per-line transactions with inventory_id, item_name, quantity and amount. Do not apply 0002 unchanged to this database. Design and test a compatible atomic bill writer, update dependent read paths and verify stock/debt rollback before enabling real sales. The Phase 1 UI preserves the cart when that RPC is missing.

## Checks

Run npm ci, node --experimental-strip-types --test tests/catalog.test.mjs on Node 24, npx --no-install tsc --noEmit and npm run build. The catalog tests mock HTTP responses and verify query construction and pagination. They do not prove live tenant isolation. The repository ESLint 10 configuration currently fails loading the React plugin. Use an isolated ESLint 9 runner to inspect changed files until the toolchain is reconciled.
