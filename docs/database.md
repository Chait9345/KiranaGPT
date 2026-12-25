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
| 0006 | 24 Dec 2026, 22:27 | Supabase connector, with the owner's OK. Rows compared before and after: no change |
| 0007, 0008, 0009, 0010 | 25 Dec 2026, 11:05 | Supabase connector, with the owner's OK. Run without comments, and without the four functions of 0007 that 0008 replaces. Tested to give exactly the same database |
| 0011 | 25 Dec 2026, 16:45 | Supabase connector, with the owner's OK. Rows compared before and after: no change |

Before and after the last four, items, customers, bills, payments and cancellations were compared: identical. The live structure was then compared with the tested one: identical.

## Demo shops

"Try a demo shop" opens a new account without an email for each visitor and fills it with made-up items. It works only while **Allow anonymous sign-ins** is on in Supabase (Authentication, Sign In / Providers). Supabase allows about 30 new ones an hour, which can be raised under Rate Limits.

They stay in the database. `supabase/demo-cleanup.sql` deletes those older than 30 days and touches nothing else. Run it by hand in the SQL Editor when the list of users gets long.
