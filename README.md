# KiranaGPT

A shop app for Indian kirana (neighbourhood grocery) stores: stock, billing and udhaar (customer credit), in English and Hindi. AI helps where it saves typing, such as reading a supplier's bill from a photo. Selling and udhaar keep working without it.

**Live app:** https://kirana-gpt.vercel.app

## What it does today

- **Home:** New sale, today's numbers, the jobs that need you, a short forecast and the latest bills.
- **Sell:** search, scan or tap items, then save a cash, UPI or udhaar sale. On a phone, Cash and UPI are in the bar at the bottom, and a second tap saves. Prices come from the database, and stock, udhaar and the bill change together or not at all. The bill can be sent as a WhatsApp message.
- **Stock:** add and edit items, low-stock filter (fewer than 5 left), barcodes.
- **Barcode scanning:** EAN-13, EAN-8 and UPC-A with the phone camera, or typed by hand.
- **Check a delivery:** take or upload a photo. AI fills a list for you to check. Anything unclear stays empty until you fill it in.
- **Udhaar:** balances, credit limits and WhatsApp reminders you review before sending.
- **Dimaag AI and Ask AI:** what to do first, and answers based on totals the app works out itself.
- **Receive goods:** the bill is counted against what really came. Missing packs stay on a list until they come.
- **What to buy:** "I have ₹5,000, what should I order?" A list worked out from sales, stock, buying prices and packs, with a reason for every line. [How it works and how good it is](docs/forecast-and-plan.md)
- **Profit and money:** gross profit from real buying prices, money standing still, goods close to their date.
- **Voice and text:** "Do kilo chawal aur teen biscuit Gupta ji ke udhaar mein" prepares the bill. It is saved only after a tap. [How it stays safe](docs/voice-actions.md)
- **Demo shop:** one tap, no account.

What is live and what is still waiting is in [docs/changelog.md](docs/changelog.md) and [docs/database.md](docs/database.md). Known limits: no returns of part of a bill, no rent or wages, no "forgot password".

## How it is built

- **Next.js 16** (App Router, Server Actions), React 19, TypeScript, Tailwind CSS 4, Radix dialogs
- **Supabase:** Postgres, login and row level security. Every shop is one login and can only reach its own rows.
- **Groq:** `openai/gpt-oss-120b` for text, `qwen/qwen3.8-27b` for photos. Both can be changed in the environment.
- **html5-qrcode** for barcodes, **Serwist** for installing the app. Only the app's own files are stored on the phone, never shop data.

What is sent to the AI: bill photos you choose, item names with stock and price, customer names with balances (only for questions to the assistant), recent bill lines, and what you say or type to it. Phone numbers and account ids are not sent.

## Run it

Needs Node 22.18 or newer.

```bash
npm install
cp .env.example .env.local   # add your own keys
npm run dev
```

For a new Supabase project, run every file in `supabase/migrations/` in order in the SQL Editor. Details and safety rules are in [docs/database.md](docs/database.md).

## Tests

```bash
npm run check        # lint, types, unit tests and database tests
npm run build:bench && npm run test:e2e   # the whole app in a real browser
```

Tests never touch the live project. Database tests build a throwaway Postgres from the migrations (`TEST_DATABASE_URL`, default `127.0.0.1:55432`). Browser tests use that database with the real Supabase data API ([PostgREST](https://postgrest.org), set `POSTGREST_BIN`) and small stand-ins for login and AI in `tests/bench/`. The same checks run on GitHub for every pull request.
