# Bills, payments and plans by voice or text

Say or type it to the assistant:

| Say | What happens |
|---|---|
| "Do kilo chawal, aadha kilo chini aur teen biscuit ka bill" | A bill to check |
| "Gupta ji ne 500 jama kiye" | A payment to check |
| "Do kilo nahi, teen kilo kar do", "biscuit hata do", "cash nahi udhaar" | The open bill changes |
| "₹5,000 mein kya kharidu?", then "budget 3000 kar do" | A buying plan, then a smaller one |
| "Chini kitne din chalegi?" | An answer from your sales, or that there are too few |
| "Aaj kitna munafa hua?", "Paisa kahan phansa hai?" | Worked out from your records |
| "Agar tel ₹5 mehnga ho jaye?" | Only a calculation, nothing changes |

## How it stays safe

1. **Clear questions need no AI at all**, so they also work when it is down.
2. For the rest the AI only copies: which kind of task, names, and the number words exactly as said. "Dhai" becomes 2.5 in our code (`src/lib/spoken-number.ts`).
3. **A number, item or person that was not in the sentence is thrown away.**
4. Item, price, stock and balance come from the shop's records. If two fit, the owner chooses. An unclear item stays on the card and is never dropped silently.
5. The card is stored for 15 minutes for this shop only. **Nothing is sold or paid before the tap.**
6. At the tap everything is read again. A new price, less stock or another balance: the card is shown again first.
7. Saving uses the same checkout and payment functions as the screens. Two taps, or an answer lost on the way, still make one bill.

The AI gets the sentence and, for a correction, the open bill without balances. It never gets phone numbers.

For each AI call the app keeps: which feature, which model, how long, whether it worked and how many tokens. Never the words. How often owners correct the AI can be seen from drafts with a version above 1.

## Measured with the real AI

**Not finished.** 75 made-up sentences in English, Hindi and Hinglish wait in `tests/fixtures/tasks/phrases.json`, with misheard words, corrections and tricks. On 25 December 2026 the free AI plan ran out after 6:

| | |
|---|---|
| Right | 5 of 6 |
| The miss | "One and a half litre" was not understood as a number. The card asked for it. Fixed |
| A wrong card that could have been saved | 0 |
| Time for one answer | 0.4 to 0.9 s |
| Tokens for one answer | about 1,080 in, 300 out |

8 of the 75 need no AI.

Measure again: `GROQ_API_KEY=... npm run eval:tasks`. It takes most of a day's free quota.

**Speech itself is not measured:** noise, accents and cheap microphones need a real phone in a real shop.

## Cost of one answer

About ₹0.05, at the price reported since 1 December 2026 for `openai/gpt-oss-120b` ($0.33 per million tokens in, $0.71 out).

## Not possible, on purpose

Deleting or changing saved bills, ordering from a supplier, sending messages, other shops, skipping the tap. The assistant says so.
