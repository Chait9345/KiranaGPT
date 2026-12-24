# The forecast and the buying plan

No AI in either. The same records always give the same answer. Code: `src/lib/forecast.ts` and `src/lib/buying-plan.ts`.

## How the forecast works

1. **Which days count.** A day counts only when the shop made bills and the item was there. A day without stock says nothing about how much people wanted.
2. **How much is known.** Under 7 usable days: no forecast. 7 to 27: the plain average with a wide range. From 28: the best of five or six simple methods.
3. **Which method.** Each one is tried on the shop's own past, standing on a day and knowing only the days before it. It must beat the plain average by 5%, or the average is used.
4. **Sudden change.** When the last week or two are very different from the four weeks before, only the recent days count.
5. **Festivals** count only when the owner enters one with a percentage.

## How the plan works

1. Needed = expected sales until the next purchase + some safety, minus what is in stock and what the supplier still owes.
2. Rounded up to whole packs. Items without a buying price are left out and listed, never guessed.
3. Of all combinations that fit the money, the one that saves the most sales wins. Daily needs count three times, so a high margin never pushes out salt.
4. Money kept back is never touched. Nothing is ordered, and stock does not change.

## How good is the forecast?

Measured on **made-up shops**, 60 items per row, each forecast for 25 or so different days it had never seen. The number is how far off it was, as a share of what really sold (lower is better). Run it: `npm run eval:forecast`

| What the item does | Days ahead | This app | 28-day average | 7-day average | Same as last days | Too high (+) or low (-) | Inside the range |
|---|---|---|---|---|---|---|---|
| steady | 3 | 16% | 15% | 18% | 21% | +1% | 79% |
| growing by half in 4 months | 3 | 15% | 14% | 16% | 19% | -3% | 76% |
| falling by a third in 4 months | 3 | 18% | 17% | 19% | 22% | +5% | 79% |
| doubles in the last weeks | 3 | 19% | 31% | 19% | 19% | -11% | 60% |
| busy weekends | 3 | 16% | 37% | 37% | 69% | +1% | 96% |
| sells on few days | 3 | 102% | 100% | 107% | 119% | +8% | 86% |
| steady, but often out of stock | 3 | 15% | 30% | 30% | 39% | +1% | 77% |
| steady, no bills on every fifth day | 3 | 16% | 21% | 25% | 30% | +1% | 79% |
| steady | 7 | 11% | 11% | 14% | 14% | +1% | 80% |
| growing by half in 4 months | 7 | 11% | 10% | 12% | 12% | -4% | 74% |
| falling by a third in 4 months | 7 | 13% | 13% | 14% | 14% | +6% | 76% |
| doubles in the last weeks | 7 | 21% | 35% | 20% | 20% | -16% | 48% |
| busy weekends | 7 | 10% | 10% | 13% | 13% | +1% | 96% |
| sells on few days | 7 | 67% | 64% | 80% | 80% | +3% | 83% |
| steady, but often out of stock | 7 | 11% | 29% | 29% | 29% | +1% | 80% |
| steady, no bills on every fifth day | 7 | 10% | 18% | 21% | 21% | +1% | 81% |

**Clearly better** than simple averages when the item was often out of stock, when the shop was closed on some days, and for the next few days when weekends are busy.

**No better** for steady items. There the plain average is just as good, and the app mostly uses it.

**Weak:**
- When sales suddenly double, it needs about a week to follow. Last week's average is slightly better then.
- Items that sell once in a few days cannot be forecast well by anybody. The app marks them.
- The range should hold the real number 8 times out of 10. For slowly growing or falling items it is 7 to 8 times, right after a sudden change about 5 to 6 times.

## How good is the plan?

40 made-up shops with 60 items, a tenth of the money kept back, compared with "fill up the emptiest shelves first". Both know the same forecast. Per shop:

| Budget | Plan | Over the money | Broken packs | Wants served | Daily needs served | Sales missed | Earned on what was bought | Spent | Still unsold after 18 days | Slowest |
|---|---|---|---|---|---|---|---|---|---|---|
| ₹2,000 | this app | 0 | 0 | 60% | 71% | ₹37808 | ₹376 | ₹1795 | ₹0 | 10 ms |
| ₹2,000 | emptiest first | 0 | 0 | 60% | 60% | ₹38405 | ₹222 | ₹1760 | ₹10 |  |
| ₹5,000 | this app | 0 | 0 | 63% | 84% | ₹35408 | ₹812 | ₹4494 | ₹0 | 3 ms |
| ₹5,000 | emptiest first | 0 | 0 | 62% | 62% | ₹36506 | ₹552 | ₹4457 | ₹23 |  |
| ₹10,000 | this app | 0 | 0 | 66% | 93% | ₹31442 | ₹1593 | ₹8993 | ₹2 | 4 ms |
| ₹10,000 | emptiest first | 0 | 0 | 66% | 65% | ₹33281 | ₹1101 | ₹8966 | ₹43 |  |

- Never over the money, never a broken pack.
- With ₹5,000, daily needs were covered 84% instead of 62%.
- These are simulated customers. **It does not show that a real shop earns more.** Only a pilot can.

## How fast?

The whole app in a real browser on a small computer with 2 processor cores, made-up shops with 3,000 customers and 5,400 bills of 5 lines. Middle of 3 to 5 tries. Without internet travel time. Run it: `npm run eval:speed -- 500 2000 10000`

| Items | Bills in 90 days | Type a name to search | Find by barcode | Save a bill | What to buy (whole shop) | Make a ₹20,000 plan | Profit and money | Dashboard | Requests to the database for a plan |
|---|---|---|---|---|---|---|---|---|---|
| 500 | 5,400 | 306 ms (slowest 432) | 304 ms (slowest 310) | 145 ms (slowest 145) | 615 ms (slowest 690) | 891 ms (slowest 2313) | 437 ms (slowest 462) | 254 ms (slowest 538) | 12 |
| 2,000 | 5,400 | 301 ms (slowest 432) | 300 ms (slowest 304) | 138 ms (slowest 138) | 945 ms (slowest 1181) | 910 ms (slowest 2334) | 480 ms (slowest 511) | 473 ms (slowest 528) | 16 |
| 10,000 | 5,400 | 299 ms (slowest 411) | 297 ms (slowest 301) | 149 ms (slowest 149) | 1228 ms (slowest 1276) | 1391 ms (slowest 2826) | 1169 ms (slowest 1241) | 507 ms (slowest 557) | 32 |

Search waits 0.22 s after the last letter on purpose.
