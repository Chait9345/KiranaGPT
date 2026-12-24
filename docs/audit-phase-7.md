# Audit before demand, money and voice actions

Ten passes over the code and the live database on 25 December 2026 (live: read only). Branch `refine/phase-7`, based on `refine/stage-4` (5ac71f2). Part of this was written down while the new parts were already being built, so findings say what was done about them.

## The ten passes

| # | Looked at | What was found | What was done |
|---|---|---|---|
| 1 | Architecture | Next.js server actions, one folder of shared rules in `src/lib`. Two pull requests are live, stage 4 waits in a third. No `CLAUDE.md` or `AGENTS.md` in the repo | New code sits next to the old: same date, money, quantity, matching and checkout helpers. No second checkout, no second assistant |
| 2 | Database | Truth lives in: `inventory.stock_level` (stock), `transactions.items` (sale lines), `khatabook.total_debt` with `khata_payments`, `deliveries` with lines and fixes, `bill_cancellations`. **Missing: a record of stock moves, and what sold goods had cost** | 0008 adds both. Existing rows stay as they are |
| 3 | AI | One file knows the models. Answers follow a fixed schema and are checked. Biggest risk: an AI that calculates | Every new number is worked out in code or SQL. The AI copies words and picks from lists |
| 4 | Goods and sales | Checkout is one database transaction, safe to repeat, with grams. Hand corrections of stock left no trace | Every change of stock is now recorded by a database trigger, whoever makes it |
| 5 | Shop reality | MRP, free goods, damage, missing packs and money back were there since stage 4. **Expiry was one date per item, although one item can have several** | 0008 adds batches. The earliest date is sold first, and expired goods cannot be sold |
| 6 | Money | Sales, cash, UPI, udhaar and supplier bills can be trusted. Rent, wages and electricity are not recorded anywhere | "Gross profit" only, and it says that those are not in it |
| 7 | Forecasting | **Live shops: 22 items, 6 bills, all from one day. Nobody has enough history.** | A shop without history gets no forecast. The owner's own estimate or an order level can be used, and is always named as such |
| 8 | Security and privacy | Row level security on every table. The app uses no all-powerful database key | The same for the 8 new tables. Paths from AI to a change are listed below |
| 9 | Speed and failures | Selling does not need the AI. Pressing twice is safe | The same for drafts and plans. Measured up to 10,000 items |
| 10 | Is it worth it? | Strongest: what to buy with ₹5,000 and why, from the shop's own records. It works without AI. Weakest: weather and general festival data | Festivals count only when the owner enters one with a percentage. No weather |

**Every path from AI to a change of records**
1. Supplier bill: AI reads, the owner counts and taps "Add to stock".
2. Voice or text bill and payment: AI copies words, the app builds a card from the records, the owner taps "Save". The tap counts only for the version on the screen.
3. Voice "add stock": opens the usual form with the number typed in.

There is no fourth one.

## Result in ten points

1. **Works already:** selling, bills, udhaar, scanning, receiving, Hindi, demo shop.
2. **Needs checking by a person:** real supplier bills, speech in a real shop, iPhone. See [test-report.md](test-report.md).
3. **Was missing:** costs per sale, stock moves, batches, forecast, buying plan, actions by voice.
4. **Data it depends on:** at least 7 days with sales for a careful guess, 28 for a full one. Buying prices from deliveries or typed in.
5. **Risks:** checkout runs inside a new trigger (covered by 94 database tests). The free AI plan runs out within a day of heavy use.
6. **Order of work:** costs and moves, forecast, plan, money screen, voice actions, measuring.
7. **Files and migrations:** see [phases-7-8-9-12.md](phases-7-8-9-12.md). Migrations 0008, 0009, 0010, each with a way back.
8. **Tests needed:** 19 to 53 of the brief. All mapped in the same file.
9. **Depends on others:** Supabase, Vercel, Groq, and the browser's own speech service.
10. **Still blocking:** the owner's OK for the live database, AI quota for measuring, a real shop for a pilot.
