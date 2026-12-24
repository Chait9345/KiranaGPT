# How well do the assistant and Dimaag AI answer?

Both only use facts that the app worked out from the shop's records. Questions, made-up shop and right answers are in `tests/fixtures/assistant/shop.json`. An answer counts only when it holds the right facts, has no number that is not in the records, and is in the language of the question.

## First measurement, 25 December 2026

Real AI (`openai/gpt-oss-120b` on Groq), through a test deployment.

| | Right |
|---|---|
| Assistant, 19 questions in English, Hindi and Hinglish | 16 |
| Dimaag AI, 1 shop in 2 languages | 1 |

What went wrong, and what changed:

| Mistake | Change |
|---|---|
| "kal ki bikri kitni thi?" gave today's sales | The AI is told that kal is yesterday when it is about sales, and gets the last seven days one by one |
| "aaj kis kis ne udhaar liya?" also named someone who took it earlier | The app now works out who took udhaar today |
| "चीनी कितनी बची है?" was not found, although Sugar was there | The app finds the item first and tells the AI which one it is |
| One answer showed internal words like `sells_at` | Not allowed any more |
| Dimaag in Hindi put a small item before goods that were already paid for | Which kinds of jobs come first is now a rule. The AI only chooses inside a kind and says why |
| The same question could get a different answer | The AI now runs without randomness |

## Second measurement

**Not finished.** The free AI plan's daily amount of text was used up. Only one Dimaag shop was measured with the new wording, and it was right. The new wording for the assistant is tested for what it sends, not yet for what comes back.

Measure again: `GROQ_API_KEY=... npm run eval:assistant` (about 12 minutes on the free plan)
