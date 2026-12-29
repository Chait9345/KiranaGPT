# Change log

What was built for Bharat AI Launchpad 2027, by date. Work before 24 December 2026 is the starting point (commit `b7cf53f`, 23 August 2026).

## A clearer layout, 29 December 2026

The look, the prices and the way stock, udhaar, profit and the forecast are worked out are the same.

**Everywhere**
- One name for each screen and action, in English and Hindi. The menu is in groups, and every screen has the same header.
- The + button is in the top bar, so it no longer covers anything.
- The new names also work by voice. The old ones still do.
- The browser tab says which page is open, in the chosen language, and never names a customer.
- "1 item" and "1 day" are written correctly.

**Sell**
- On a phone the bar at the bottom has the total, View cart, Cash and UPI. The first tap asks, the second saves, and a quick double tap does not count.
- "Sale saved" and problems show where the eyes are, and screen readers say them.

**Home**
- New sale and today's numbers come first and fit on the first screen. Then a smaller picture of the shop, Needs you, a short forecast and the latest five bills.
- Stock at selling prices is now on Profit and money, and the number of customers who owe is on Udhaar.

**Dimaag AI, and Profit and money**
- Dimaag AI starts with what to do first, then one line for yesterday's sales.
- Profit and money starts with the profit. Long explanations open with "How is this worked out?". Warnings always show.
- No longer shown: the number of bills in the last 7 days, and their sales split into cash and UPI.

**Front page**
- A shorter text, with "Try the demo shop" first. The language can be changed on sign-in, sign-up and the demo page.

**For developers**
- The service worker is off in `npm run dev`, where it kept serving old code.

Not yet seen: a real phone, a real screen reader, and the live database and AI.

## Microphone and scanner on the iPhone, 26 December 2026

- The microphone works without the browser's speech service: the app records the sentence and the server turns it into text. A blocked microphone is explained.
- The microphone button can no longer stay on when a browser never answers.
- The scanner asks the iPhone for a sharp picture, and its beep is ready before the first scan.
- Not yet seen: a real iPhone, and how well real speech is understood.

## iPhone screen, 26 December 2026

- Chrome on iPhone reports room for the notch even below its own bar. That pushed the buttons out of the top bar. In a browser tab that room is no longer added, and the bottom menu is lower.
- Text follows the width of the iPhone's screen. Boxes stay at 16 px, or iPhones zoom in.
- Android and computers are unchanged.

## 25 December 2026, selling, profit and forecast (database update 0011)

**Selling**
- A customer can be chosen, or added by name and phone, on every bill. Only udhaar adds to what they owe. A phone number that is already known is not added twice.
- UPI shows a QR with the exact amount. The bill is saved only after the owner has seen the money and says so: the app cannot see the bank.
- Type what the customer gave, and the change is shown.
- Offers go only to customers who said yes to them. The owner sends each message.

**Profit**
- Buying price next to selling price, with what is earned on each. One page to fill in all items.
- Real profit: gross profit minus the monthly costs for those days and goods thrown away. An estimate.
- Counting the cash at the end of the day.

**Forecast**
- Festivals (dates for 2027 are in the app) and the weather of the shop's city now change the forecast. How much more sells is an estimate, and the screens say so.
- The AI suggests goods for any festival or event. It may only link items the shop really has, and at most +150%.
- A new shop without sales: the AI guesses the daily sale, the owner corrects it. Real sales replace it.
- A forecast card on Home. Dimaag and festival answers are kept, so the same question costs one AI call.

**Smaller things**
- The mic: one tap to speak, always an answer on the screen, and a question asked too early waits for its turn.
- Ask AI in the middle of the bottom bar, the mic at the top, one small button for the language, a side menu that scrolls.
- "Add item" under the plus button, a list of units, a warning level for each item. Smart Scan is gone from Stock. Bill photos stay in Receive goods.
- An optional second AI provider: `BACKUP_AI_URL`, `BACKUP_AI_KEY`, `BACKUP_AI_MODEL`.

## 25 December 2026, the new look

Only the look changed. What the app does, its prices, stock, udhaar, AI and database are the same.

- The shop itself is the front page: a picture of the shop with its own name on the sign, and today's four numbers around it.
- One set of colours, the Poppins font for English and Hindi, larger numbers, and buttons that a thumb can hit, on every screen.
- Plain pictures of goods next to names in Sell, Stock, bills, deliveries and plans. They are chosen from the name and are only decoration.
- On a phone the bottom bar has Home, Sell, the voice button, Stock and Khata. Everything else is in the menu.
- Windows open from the bottom on phones. Anything not saved yet has a dashed orange border and says so. Saved things are green with a tick.
- New: a bar that shows where the plan's money goes, a bar that splits sales into cost and profit, "Missing" next to "You counted", and "Low" and "Near expiry" as words in Stock.
- Fixed on the way: a very long customer name made the udhaar list wider than the phone.

## 25 December 2026, corrections by voice (after the first live test)

- "Do nahi, teen kar do" now changes the bill. Before, it was ignored without a word. When a correction is not understood, the app says that nothing changed.
- "Paune do" is 1.75, also when the AI copies only "do". Cash, UPI or udhaar count only when they were said.
- Customers are found when the name is said in Hindi and saved in English letters, or the other way round.
- Answers to Hinglish commands come in Hinglish.

## 25 December 2026, demand, money and voice actions

- **What to buy:** a plan within a budget, with a reason for each line. It never spends more, never breaks a pack and never changes stock.
- **How long the stock lasts**, as a range, only for items with enough sales.
- **Profit and money:** what sold goods cost, gross profit, money in stock and udhaar, slow goods, margins.
- **Dates:** several batches per item. The earliest goes first, and expired goods cannot be sold.
- **Bills, payments, corrections and plans by voice or text**, saved only after a tap.
- Every change of stock is recorded.
- Measured: [forecast, plan and speed](forecast-and-plan.md). Record of what is done and what is not: [phases-7-8-9-12.md](phases-7-8-9-12.md). Audit: [audit-phase-7.md](audit-phase-7.md).
- Fixed on the way: forecasts were slow in big shops (5 s, now about 1 s), and sudden changes in sales were noticed too late.

## 24 and 25 December 2026, stage 4

**Receive goods**
- Photograph the supplier's bill, count what really came, and only then does it go into stock. A bill can also be typed in.
- Each line shows the bill's own words, what the bill promises and what was counted, with the difference and what each pack really cost. Example: 10 paid and 2 free for ₹90, 10 counted: 2 missing, ₹9 a pack instead of ₹7.50.
- Cases, dozens, kg and free goods are turned into the shop's own units. A case size is asked for once, then remembered.
- A printed name is matched by the owner once and remembered for that supplier. The app only ever suggests, and never a different size.
- Missing or damaged packs stay on a list until they come, the money comes back, or the owner lets them go. The message to the supplier is written for you, and you send it yourself.
- Goods are added once, however often the button is pressed or the answer is lost. The same bill twice is noticed. A mistake can be cancelled while the goods are still there.
- Tax or discount at the bottom of the bill can be shared over the items.
- Smart Scan on the Inventory screen now hands its photo to Receive. Before, it added a bill's items straight to stock without a count.

**The dashboard, Dimaag AI and the assistant use one list**
- What needs the owner is worked out once from the shop's records: goods due from suppliers, items that cost more than they sell for, items that ran out, udhaar to collect. Every entry opens the right page.
- The dashboard also shows today's sales and the udhaar paid back today, split by cash and UPI.
- The AI in Dimaag may only choose from that list and say why. A job it makes up, or a number that is not in the records, is dropped. Without the AI, the list still works.
- The assistant now knows what items cost, what each earns, best sellers, and what suppliers owe.

**Look and menus**
- The theme, the background and the menus stay as they were. "Receive goods" is added to the side menu, and "Scan Bill" in the quick-action button opens it.
- The welcome logo, the card animations and the scanning animation are back. The logo now fades out by itself, also when a slow phone is still loading the page.
- The phone menu works with a keyboard, closes with Escape, and no longer hides its last entries behind the bottom bar.
- Shops with more than 1000 items see all of them.

**AI reading, measured**
- See [bill-reading.md](bill-reading.md). Trying the real AI on six made-up bills showed that the first version mixed up cases and packs. The AI now only copies each cell, and code does the splitting.
- When the AI is busy, the app waits and tries again by itself.

- On real supplier invoices the first version mixed up quantity columns and took returned goods for new ones. Both are fixed: 104 of 104 numbers right on eight invoices, and all right on three it had not seen.
- The assistant and Dimaag were measured too, and five kinds of mistakes were fixed. See [assistant.md](assistant.md).

**Hindi and voice**
- Every screen, window, message, date and screen-reader label is in Hindi when Hindi is chosen, including sign-in, the front page and the error pages.
- Voice opens screens at once, without the AI: "स्टॉक दिखाओ", "udhaar kholo", "माल आया है".
- "500 ग्राम चावल बेचो" finds Rice in the shop's own list and types 500 g into the "How much?" window. "Add 5 kg sugar" opens the item with the new total typed in. Nothing is sold or saved until the owner taps.
- When several items fit, all of them are shown. Before, the first partial match was taken.
- Any other question goes to the assistant: "sabse zyada udhaar kiska hai".
- What was heard is always shown. The button also works with a keyboard.

**Shared phones and sign-in**
- The sign-in is renewed on the way to a page. Before, every page after the first hour had to renew it again.
- Signed out from another phone during a sale: nothing is billed, the owner is told, and the cart waits for that shop only.
- A photo or spoken question that was not used yet is forgotten at sign-out. An AI answer that comes after signing out does nothing.
- Creating an account now says to open the link in the email. Before, it went back to the sign-in page without a word.
- Problems with signing in are explained in the owner's language, and a link can no longer put its own message on that page.

**Demo shop**
- "Try the demo shop" on the front page, or the link `/demo`, opens a shop filled with made-up items, customers and sales. No sign-up. Every visitor gets their own, and the names say "(demo)".
- It works only while anonymous sign-ins are switched on in Supabase. Otherwise the page says the demo cannot be opened. See [database.md](database.md).

**Names of groceries**
- चावल, chawal and rice find the same item: in the search boxes, by voice and when matching a supplier's bill. The list is in `src/lib/kirana-words.ts`.

**Easier to use for everyone**
- Pages can be zoomed. Long windows scroll on a phone held sideways, so "Save" can always be reached.
- Every page has a title for screen readers, and the cart's amount button says its amount.
- For people who asked their phone for less motion, nothing slides in. For everyone else nothing changes.

**Small fixes**
- The front page no longer scrolls sideways on narrow phones, and pages that do not exist say so in the app's own style.
- "Take photo" in Smart Scan works as soon as the camera shows a picture. Before, a quick tap did nothing.
- On tablets the side menu no longer slides up at the end of a page.
- The assistant knows who took udhaar and who paid.

## 24 December 2026

**Database update 0006** was applied to the live project at 10:27 pm, with the owner's approval. Items, customers, balances and bills were compared before and after: nothing changed. The five old bills got their numbers.

**Selling, second part**
- Every bill has a number and can be found again by number or day, shared, downloaded or cancelled. Cancelling puts the stock back and takes the amount off the customer's udhaar. The bill stays on record.
- One sale is one bill, always. If the internet drops after the tap, the app finds the saved bill by itself. Tested with double taps, lost answers, refreshes and carts changed in between.
- Loose goods: tap sugar and choose 250 g, or type any weight. Two ₹25 packs and 250 g at ₹50 a kilo make ₹62.50.
- UPI is counted apart from cash.
- The cart survives a refresh, a language change and a look at another screen. If a price or the stock changed meanwhile, the cart shows what changed before anything is billed.
- The bill is a PDF made on the phone, with correct Hindi, and is never uploaded. A failed PDF or a closed share menu never touches the sale.

**Udhaar, second part**
- Money received can be recorded and lowers the balance. A payment typed by mistake can be taken back, and both entries stay on record.
- Each customer has a page with every bill and payment, and the balance always adds up.
- Reminders are shown first and can be changed before WhatsApp opens. The list shows only the last four digits of a phone number.
- Trust scores were removed: nothing in the app ever worked them out.

**Faster start**
- Removed the logo screen that covered every page for about a second.

**Phase 1, first part**
- Quick Sell loads stock and customers again, with search across the whole shop.
- Customer editing works. Trust scores no longer change when the ledger is opened.

**Checkout**
- The database function now matches the real bills table. Tested with two phones buying the last piece, a price changed mid-sale, a failing second item, the credit limit, and one shop trying to use another's stock.
- A saved sale says so, with the total and the new udhaar balance. Before, the screen only went empty.
- The bill is sent as a WhatsApp message. PDF upload was removed: it never worked, and the storage folder was public.

**Numbers you can trust**
- Dimaag and the assistant now see sales. They were asking for columns that do not exist and hid the error, so sales always looked like zero.
- Low stock, sales and udhaar are worked out in one place and shared by every screen.
- "Today" starts at midnight in India instead of 5:30 am.
- When data cannot load, screens say so instead of showing ₹0.

**Mistakes no longer cost data**
- An empty stock box used to save 0 and wipe the item's stock. It is now refused, as are negative numbers.
- Forms keep what was typed when saving fails.
- A short loss of internet used to reload the page and empty the cart. The cart now stays.

**AI**
- Moved off two models that Groq shut down in August and September 2026.
- Bill reading accepts uploaded photos, every field can be edited, and unclear numbers stay empty.
- AI calls need a login and are limited per shop. Phone numbers and account ids are no longer sent.
- Answers follow how the question was typed (English, हिंदी or Hinglish), and amounts are copied exactly.

**Scanner**
- Closing it no longer crashes the app. Camera problems are explained and a code can always be typed.
- Works inside Quick Add. Only real retail barcodes are accepted, and leading zeros are kept.
- After a scan the window stays open: scan the next pack, add one more, or finish. A pack held still counts once.
- A new barcode can be linked to a product you already have, or added as a new product, without losing the cart. If two products share a barcode (old and new price), you pick the one in your hand.

**Phone screens**
- The bottom menu no longer covers the end of the page or the assistant's question box.

**Staying online**
- The free database is paused after a week of little use, and then nothing in the app works. It had happened: the app could not find its database until 3:46 pm today. A small check now runs four times a day to keep it awake.

**Speed**
- The app's server now runs in Mumbai, next to the database. It was in Washington, so every tap crossed the world several times.

**Safety and quality**
- WhatsApp reminders add India's country code. Ten-digit numbers were being read as foreign numbers.
- Next.js updated to 16.5.3 to close known critical security holes.
- The offline helper crashed on every start and would have stored private pages. It now works and stores only app files.
- Lint works again. Added 18 unit, 21 database and 34 browser tests that run on every pull request.
