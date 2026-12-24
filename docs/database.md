# Database

## Set up a new project

Run the files in `supabase/migrations/` in order, `0000` first. `0000` records the tables that were originally made by hand in the dashboard, so a fresh project now works from this repo alone. It only creates what is missing.

`0002` is kept for history. It writes columns that do not exist, and `0005` replaces it.

## Keep the repo and the live database the same

`supabase/structure.json` is the structure of the live project (tables, rules, permissions, functions, no rows). `live_until` in it names the last migration applied there. A test builds a database from the migrations up to that one and compares the two.

After changing the live database, run `supabase/tests/structure.sql` there and save the result over `supabase/structure.json`. If the test then fails, someone changed the database without adding a migration.

The live project has no Supabase CLI migration history, because every change so far went through the SQL Editor. Do not run `supabase db push` against it before that history is repaired.

## Rules for changing the live database

1. Write a new numbered migration. Never edit one that has been applied.
2. Only add. Do not drop, merge or rewrite existing rows.
3. Test it on a private copy with `npm run test:db`.
4. Get the owner's OK, then apply it and update `structure.json` and `live_until`.
5. Add a file in `supabase/rollback/` that takes it back out, and test that too.

## Applied to the live project

| Migration | When (IST) | How |
|---|---|---|
| 0001, 0003 | before December 2026 | SQL Editor |
| 0002 | before December 2026 | SQL Editor, replaced by 0005 |
| 0004 | 24 Dec 2026, 16:40 | SQL Editor |
| 0005 | 24 Dec 2026, 17:19 | SQL Editor, added to the repo afterwards |
