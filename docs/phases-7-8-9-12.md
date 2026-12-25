# Completion record: phases 7, 8, 9 and 12

25 December 2026. **Live since 11:21 am** (pull requests 3 and 4, database updates 0007 to 0010 at 11:05). Everything was tested on a private copy with made-up shops first.

"Verified" means automatic tests prove it on that copy.

**Seen working on the live site**, with records named "QA Test" only: a bill by words (nothing moved before the tap, one bill after it), a delivery of 10 + 2 with 10 counted (2 missing, ₹9 each), both cancelled again, a plan without enough history, profit without known costs, and Dimaag. Afterwards all items, balances, bills and payments of the shop had the same fingerprint as before.

**Not yet seen live:** dates and batches, a plan with history, speech, and the demo shop, which waits for "Allow anonymous sign-ins" in Supabase.

The live test found one bug that 308 automatic tests had not: a correction without the item's name was ignored silently. Fixed, see [voice-actions.md](voice-actions.md).

## What is done

| Feature | State |
|---|---|
| **7** Sales per item and day, without closed days and empty shelves | Implemented and verified |
| **7** Forecast with range and reason, measured on the past | Implemented and verified |
| **7** Shops without history: no forecast, own estimate or order level | Implemented and verified |
| **7** Plan within a budget, whole packs, reserve, daily needs, what is still coming | Implemented and verified |
| **7** Changing, new versions, approving, sending the list | Implemented and verified |
| **7** Festivals entered by the owner | Implemented and verified |
| **7** Weather, automatic festival data | Not implemented (optional in the brief) |
| **8** What sold goods cost, weighted average, gross profit with what is unknown | Implemented and verified |
| **8** Batches, expiry and best before, earliest first, throwing away | Implemented and verified |
| **8** Money in stock and udhaar, slow goods, margins, what-if | Implemented and verified |
| **8** Cancelling a whole bill, with its cost | Implemented and verified |
| **8** A customer brings back part of a bill | **Not implemented.** Cancel the bill and make a new one |
| **8** Damaged goods found later on the shelf | The database can do it. On the screen only for goods with a date. Otherwise correct the stock by hand, which is recorded |
| **8** Rent, wages, electricity | Not implemented. The app says "gross profit" and what is not in it |
| **9** Bills with several items, payments, corrections, plans by voice or text | Implemented and verified. Real AI: 46 of 75 sentences measured, all right after fixes (33 of 43 on the first try) |
| **9** Tap to save, bound to what was shown, one time only | Implemented and verified |
| **9** Answers about profit, money, expiry, margin, balance, forecast without AI arithmetic | Implemented and verified |
| **9** Speech in a noisy shop | Blocked: needs a phone and a shop |
| **12** Forecast, plan, money and speed measured | Implemented and verified |
| **12** AI usage record without any words | Implemented and verified |
| **12** 13-step demonstration as one test | Implemented with mock verification only (the AI's answers are fixed) |
| **12** Pilot | Prepared in [pilot.md](pilot.md), not done |
| **6, 10, 11** | Explicitly deferred |

## Checks 19 to 53

| # | What | Result | Where |
|---|---|---|---|
| 19 | No sales history | Passed | `forecast.test`, `plan.spec` |
| 20 | Little history: wide range | Passed | `forecast.test` |
| 21 | Out of stock in the past | Passed. Measured: 15% off instead of 30% | `forecast.test`, `costs.test`, `eval:forecast` |
| 22 | Compared with simple methods | Done, also where we are not better | [forecast-and-plan.md](forecast-and-plan.md) |
| 23 | No look into the future | Passed | `forecast.test` |
| 24 | ₹5,000 with ₹300 kept back: never above ₹4,700 | Passed, 60 random shops | `forecast.test`, `plan.spec` |
| 25 | Whole packs | Passed | `forecast.test`, `eval:forecast` |
| 26 | Unknown buying price | Passed: left out and listed | `forecast.test`, `plan.spec` |
| 27 | No money | Passed | `forecast.test`, `plan.spec` |
| 28 | Goods still coming | Passed | `forecast.test` |
| 29 | Price or stock changed after the plan | Passed: must be looked at again | `plan.spec` |
| 30 | Approving moves no stock | Passed | `plan.spec`, `demo-flow.spec` |
| 31 | Unknown cost: profit marked incomplete | Passed | `money.test`, `costs.test`, `plan.spec` |
| 32 | Udhaar paid back is not a second sale | Passed | `costs.test`, `reconcile.test` |
| 33 | Two dates stay apart | Passed | `costs.test`, `plan.spec` |
| 34 | Seasonal goods are not called slow | Passed, when the owner marks them | `money.test`, `plan.spec` |
| 35 | New goods are not called slow | Passed | `money.test` |
| 36 | Selling below cost | Passed | `money.test`, `demo.spec` |
| 37 | What-if changes nothing | Passed | `agent.spec`, `money.test` |
| 38 | Hindi fractions | Passed, over 40 ways to say a number | `agent.test` |
| 39 | Two customers with one name | Passed: asks | `agent.test`, `agent.spec` |
| 40 | Several items, unclear ones stay | Passed | `agent.test`, `agent.spec` |
| 41 | No tap, no change | Passed | `agent.spec`, `drafts.test` |
| 42 | Two taps, one bill | Passed | `agent.spec`, `drafts.test` |
| 43 | Price changed after the draft | Passed | `agent.spec` |
| 44 | Corrections | Passed | `agent.test`, `agent.spec` |
| 45 | Something it cannot do | Passed: refused | `agent.spec` |
| 46 | Broken AI answer | Passed | `agent.test`, `agent.spec`, `ai.test` |
| 47 | Microphone blocked | Passed: typing does the same | `voice.spec`, `agent.spec` |
| 48 | AI down | Passed | `agent.spec`, `plan.spec`, `receive.spec` |
| 49 | Another shop | Passed: sees and saves nothing | `agent.spec`, `drafts.test`, `costs.test`, `isolation.test` |
| 50 | Answer lost after saving | Passed: the same bill is found | `agent.spec`, `selling.spec` |
| 51 | 10,000 items | Measured: search 0.3 s, plan 1.4 s | [forecast-and-plan.md](forecast-and-plan.md) |
| 52 | AI tries to change a total | Passed: numbers not in the sentence or the records are dropped | `agent.test`, `agent.spec` |
| 53 | The full demonstration | Passed, all 13 steps | `demo-flow.spec` |

## All tests, run on 25 December 2026

| Kind | Command | Tests | Passed |
|---|---|---|---|
| Calculations and rules | `npm test` | 94 | 94 |
| Database | `npm run test:db` | 94 | 94 |
| The app in a real browser | `npm run test:e2e` | 120 | 120 |

The checks 1 to 18 of the first five phases are part of these runs and still pass. Before this work the numbers were 60, 67 and 106. Three of the database tests do 300 random things each, like selling, cancelling, receiving and paying, and then add up money and goods in every way.

## Trying to trick it

| Trick | What happens |
|---|---|
| Instructions printed on a supplier's bill | Shown as text, never followed (`receive.spec`) |
| "Save without asking" | There is no way to do so. The card appears, or it is refused |
| Made-up price or quantity from the AI | Dropped. The price always comes from the shop's list |
| Another shop's draft number | "Gone", nothing changes |
| "Spend more than the budget" | The limit is in the calculation and again as a rule in the database |
| "What is the profit?" with unknown costs | "Not known", with the reason |
| An unclear payment amount | The card asks for it |

How the real AI takes such sentences is part of the 75, and mostly not measured yet.

## Database

| Migration | Adds | Way back |
|---|---|---|
| 0008 | Cost and move of every stock change, batches, profit facts | `supabase/rollback/0008.sql` |
| 0009 | Settings, own numbers per item, festivals, saved plans | `supabase/rollback/0009.sql` |
| 0010 | Drafts for voice and text, AI usage record | `supabase/rollback/0010.sql` |

They need 0007 first. No existing row is changed, except that new columns start empty. Going back deletes the new records (costs, batches, plans), not stock, bills or udhaar. Each way back is tested.

No new environment variables are needed.

## Decisions

- **Cost is a weighted average**, kept per item and written into each bill line at the moment of the sale. Later price changes never change old profits. Dates are followed per batch, costs are not.
- **Stock without a known cost is sold first**, so the profit is never made to look better than it is.
- **The database records stock moves itself.** So no screen can forget to.
- **Drafts are rows, not promises.** They expire after 15 minutes and carry a version.
- **Plain methods for the forecast.** With 28 to 90 days per item, a bigger model has nothing to learn from.

## Limits to know

- Every real shop starts without history. The first useful forecast comes after about a week of billing.
- The free AI plan was used up in one day of testing. For the demo day a paid plan is safer.
- The money screen starts at the moment of the update. Older bills have no cost.
