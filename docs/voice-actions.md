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
3. **A number, item or person that was not in the sentence is thrown away**, and the app says when it did not get everything.
4. Item, price, stock and balance come from the shop's records. If two fit, the owner chooses. An unclear item stays on the card and is never dropped silently.
5. The card is stored for 15 minutes for this shop only. **Nothing is sold or paid before the tap.**
6. At the tap everything is read again. A new price, less stock or another balance: the card is shown again first.
7. Saving uses the same checkout and payment functions as the screens. Two taps, or an answer lost on the way, still make one bill.

The AI gets the sentence and, for a correction, the open bill without balances. It never gets phone numbers.

For each AI call the app keeps: which feature, which model, how long, whether it worked and how many tokens. Never the words. How often owners correct the AI can be seen from drafts with a version above 1.

## Measured with the real AI

25 December 2026, `openai/gpt-oss-120b` and `openai/gpt-oss-20b` on Groq. 75 made-up sentences in English, Hindi and Hinglish (`tests/fixtures/tasks/phrases.json`), with corrections and tricks. A sentence counts only when the task, every item, every amount, the customer and the way to pay are all right.

| | |
|---|---|
| First try, 43 sentences | 33 right |
| After fixing what those showed | 46 of 46 answered ones right, 7 of them without AI |
| **Not measured** | 29, among them most of the tricks: the free AI plan ran out |
| A wrong card that could have been saved at once | 1 on the first try ("बिस्कुट हटा दो" changed nothing), 0 after |
| Time for one answer | half take under 0.6 s, 95% under 0.8 s |

The fixes were made with these sentences in view, so new ones will do a little worse. What was fixed, all in code, not by asking the AI more:

| Said | Before | Now |
|---|---|---|
| "do nahi, teen kar do" (found on the live site) | stayed at 2, silently | 3. If a correction is not understood, the app says that nothing changed |
| "paune do kilo" | 2 | 1.75. Half of a number never counts |
| "... udhaar mein de do" | not marked as udhaar | udhaar. Cash or UPI count only when said |
| "आशा ने ..." with a customer saved as Asha | not found | found, by the sound of the consonants |
| "ek" when the AI writes 1 | asked again | 1 |

Measure again: `GROQ_API_KEY=... npm run eval:tasks`. It takes most of a day's free quota.

**Speech itself is not measured:** noise, accents and cheap microphones need a real phone in a real shop.

## Cost of one answer

About ₹0.05, at the price reported since 1 December 2026 for `openai/gpt-oss-120b` ($0.33 per million tokens in, $0.71 out).

## Not possible, on purpose

Deleting or changing saved bills, ordering from a supplier, sending messages, other shops, skipping the tap. The assistant says so.
