# Demo in 4 minutes

Open the live site in a private window, "Try the demo shop". Everything in it is made up, and the bills say so. One test plays all of this through and checks the records after every step: `tests/e2e/demo-flow.spec.ts`

| # | Do | Say |
|---|---|---|
| 1 | Quick Sell, search or scan a biscuit | "Every shop starts with what is on the shelf." |
| 2 | Receive goods, sample bill | "The AI copies the supplier's bill." |
| 3 | Count 10 instead of 12 | "Two are missing. The shopkeeper usually finds out never." |
| 4 | Sell one, cash | |
| 5 | Hold the microphone: "रमेश जी को दो पैकेट बिस्कुट और आधा किलो चीनी उधार में दे दो" | "Nothing is saved yet." |
| 6, 7 | Tap Save. Show Ramesh's balance | "Stock, bill and udhaar change together." |
| 8 | Ask "Aaj kitna munafa hua?" | "Worked out from what the goods cost, not by the AI." |
| 9 | Profit and money: Assam Tea | "Money that is standing still." |
| 10, 11 | What to buy, ₹5,000 | "Each line says why." |
| 12 | ₹2,000 | "Never over the money." |
| 13 | Show the stock | "A plan is only a plan." |

**If the microphone or the internet fails:** type the same sentence. **If the AI is down:** steps 1, 4 and 9 to 13 still work, a bill can be typed in, and step 8 needs no AI.
