# Test report

25 December 2026, for the version that adds receiving goods, voice, full Hindi and the demo shop.

All tests ran on a **private copy** with made-up shops: a real Postgres database built from this repo's migrations, the real data API that Supabase uses (PostgREST), and stand-ins for sign-in and the AI. Nothing here is a claim about the live site. What was tried on the live site is listed further down.

| Kind | Command | Tests | Passed |
|---|---|---|---|
| Calculations and rules | `npm test` | 60 | 60 |
| Database, with several phones at once | `npm run test:db` | 67 | 67 |
| The app in a real browser (Chrome) | `npm run test:e2e` | 106 | 106 |

They also run on GitHub for every pull request.

The newer part (demand, money, voice actions) has its own record with checks 19 to 53: [phases-7-8-9-12.md](phases-7-8-9-12.md).

## The new look, 25 December 2026

Run on the private copy, on the branch `redesign/smart-kirana`.

| Kind | Tests | Passed |
|---|---|---|
| Calculations and rules | 100 | 100 |
| Database | 94 | 94 |
| The app in a real browser (Chrome) | 126 | 126 |

- No existing test was changed or removed, and nothing in the server actions, database or API changed.
- `looks.spec.ts` checks 20 pages in both languages for readable colours, words under 13 px, small buttons and the font. The page of a single bill is not in it, because its address is new every time.
- Every word, link and button on 22 pages was compared with the version before. Only Home and the phone's bottom bar lost something: Home lost "Welcome", "Today's shop snapshot", "Outstanding across customers" and the button "Open Stock manager" (the Low Stock number opens the same list), and the bar no longer has Insights (it is in the menu).
- The 13 demo steps by a script on a phone-sized screen in Hindi, a Hindi PDF looked at by eye, and one sale with only the keyboard and reduced motion.
- Not checked: real phones, a real camera, a real microphone and Safari.

## The 18 checks from the audit

"Passed" means an automatic test proves it on the private copy. "Partly" means something is left that only a person, a real phone or a real bill can show.

| # | What must hold | Result | Still open |
|---|---|---|---|
| 1 | All six products show in Stock and in Sell, worth ₹13,400 | Passed | |
| 2 | A broken query, unreadable customers and an empty shop each say what is wrong, never a false ₹0 | Passed | |
| 3 | The last of 201 products (and of more than 1000) and of 51 customers is found. Another shop sees nothing | Passed | |
| 4 | 250 g at ₹50 a kilo and two ₹25 packs make ₹62.50. Negative, nonsense and too large amounts are refused | Passed | |
| 5 | Two phones sell the last piece at the same moment: one sale, one refusal, never below zero | Passed | |
| 6 | One unavailable item, a changed price or a full credit limit stops the whole bill. Nothing is half saved | Passed | |
| 7 | Double tap, lost answer, refresh: one bill. The same request with another cart is refused | Passed | |
| 8 | The PDF fails: the sale is safe and the bill can be opened again | Passed | |
| 9 | Long Hindi names, paise, page breaks, a closed share menu. Nothing claims "sent" | Passed. The PDF's look was checked by eye with 5 long and 60 short lines | Sharing the PDF into WhatsApp on a phone |
| 10 | Blocked, missing or busy camera, closing and opening again | Passed in Chrome with a stand-in camera. The scanner worked on the owner's phone on 24 December | iPhone Safari, the installed app, writing down phone model and time |
| 11 | EAN-8, EAN-13, UPC-A, leading zeros. A pack held still counts once, "Add one more" counts again | Passed with a filmed barcode | How often the first try works, over 20 real packs, also with glare |
| 12 | Unknown code, no connection, one code on two products, the same code in another shop | Passed | |
| 13 | Clean, bent and handwritten bills. A trick instruction printed on the bill. Nothing is saved without the owner | Passed. [Measured](bill-reading.md) with the real AI on six made-up bills: 126 of 129 fields right, no wrong quantity or amount | Real bills |
| 14 | A slow, busy or retired AI model, a broken answer, the same bill twice | Passed | |
| 15 | 10 paid and 2 free, 10 counted, 1 sold, 2 come later: stock goes 10, 9, 11, also when every step is repeated | Passed | |
| 16 | 12 counted with 1 damaged: none missing, 11 to sell. Money back adds no stock | Passed | |
| 17 | 320, 360 and 390 px, tablet, 200% zoom, a phone held sideways, keyboard, screen reader, Hindi | Passed. Every screen and window is walked through in Hindi and checked with axe, an accessibility scanner | Listening to it with TalkBack. The theme's own colours were left as they are: some small red and amber numbers have low contrast |
| 18 | Midnight in India, offline, signing out, a second shop on the same phone, the back button | Passed | |

## The AI, measured with the real models

| | Result | More |
|---|---|---|
| Reading supplier bills | 126 of 129 fields right | [bill-reading.md](bill-reading.md) |
| Understanding spoken commands, from text | 34 of 35, and 25 of 25 new ones (23 on the first try) | [voice.md](voice.md) |
| Reading real supplier invoices (one supplier, public research set) | 104 of 104 numbers, then all numbers on 3 unseen ones | [bill-reading.md](bill-reading.md) |
| Assistant | 16 of 19 questions before the fixes. The new version is not measured yet: the free AI plan's daily amount was used up | [assistant.md](assistant.md) |

Except for the real invoices, all of it is made-up data. Do not quote these numbers as results from real Indian shops.

## Tried on the live site

Only with records named "QA Test". On 24 December: a cash sale, an udhaar sale, a UPI sale that was then cancelled, a payment, and taking that payment back. Items, customers and bills of the real shop were compared before and after database update 0006 and did not change.

On 25 December, after updates 0007 to 0010: a delivery, a bill by words, a correction, a plan, profit and Dimaag. Both test records were cancelled again, and all records of the shop had the same fingerprint before and after. The demo shop waits for a switch in Supabase. Speech and the new Hindi have **not** been checked on the live site yet.

## Smart shop changes (live since 25 December, 17:01)

25 December, private copy with made-up shops: 107 unit, 100 database and 132 browser tests passed. Database update 0011 was applied at 16:45, and all records were the same before and after. On the live site Home, Sell, What to buy, Profit, prices and offers opened, and the real AI gave first guesses and Lohri goods. Its percentages were far too high, so now it only picks one of three strengths and the app sets the number. **Not checked:** the real weather service, a UPI QR scanned with a real UPI app, and the microphone on a real phone.

## What only a person can check

| Check | How | Phone and result |
|---|---|---|
| Scanner | Scan 20 different packs, count how many work on the first try. Try a shiny pack | |
| Bill photo | Photograph 5 or more real bills, compare every number | |
| Voice | The list in [voice.md](voice.md) | |
| PDF | Share a bill into WhatsApp | |
| Installed app | Add it to the home screen, then sell once and scan once | |
| Offline | Switch on flight mode during a sale, switch it off: one bill, not two | |
| UPI QR | Scan it with a UPI app, check name and amount | |
| iPhone | Scanner, voice and PDF in Safari | |

## What these tests found and what changed

- Selling failed at checkout because the database function did not match the real table. Fixed on 24 December.
- "Take photo" in Smart Scan did nothing when pressed before the camera had a picture.
- On a phone held sideways, "Save Item" in Quick Add was outside the screen and could not be reached. Long windows now scroll.
- With a keyboard or a screen reader, some pages had no title and the cart's amount button did not say its amount.
- On real invoices, quantity columns were mixed up and returned goods looked like new ones.
- A title inside a title broke the start of the sign-in page. Found by a browser test before it was published.
