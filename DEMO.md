# Demo script

A short, repeatable walk-through of the one core flow. It takes about two
minutes and needs no setup: the app ships with seed data, and the demo
conversation plays through the real pipeline (not a recording).

## How to run

```bash
npm install
npm run dev
```

Open http://localhost:5173 in Chrome or Edge (Web Speech works best there).
The demo also works in other browsers — the spoken replies and the flow still
run; only live microphone capture is Chromium-specific.

## The demo

On the home screen there is a single control, the microphone, a row of demo
chips that each fire one command through the real pipeline, and a "How it
works" card that explains the flow. Two ways to show it:

**Option A — tap the chips.** Each demo chip sends one line through the same
pipeline you would use live: a stock read, an add with a confirm, a credit
entry. Tap them in order to walk one full flow, or tap any one to show a
single exchange.

**Option B — speak it live.** Tap the microphone and say the lines in the
table below, in order. Dost replies in voice, and the numbers update live.
When it asks "Haan ya Nahi?", the microphone reopens automatically so the
answer is spoken, not tapped. Wispr Flow is the default layer — with the
Wispr app running, dictate into the focused box and it sends itself; switch
to Web Speech in Settings for in-browser mic capture (Chrome or Edge).

## The flow, line by line

| # | You say (Hindi / Hinglish) | Dost does |
|---|---|---|
| 1 | "Maggi ke kitne packets bache hain?" | "24 packets hain, lagbhag 3 din chalenge." Stock card shows 24 and 3 days. |
| 2 | "Maggi ke 10 packets add kar do." | Asks "Maggi mein 10 packets add karun? Haan ya nahi?" A confirm card shows 24 to 34 with a 2-minute timer. |
| 3 | "Haan." | Confirms and saves. "Done! 24 se 34." The Stock tab now reads 34. |
| 4 | "Ramesh ka 200 udhaar likh do." | Asks "Ramesh ke khate mein ₹200 udhaar likhun? Haan ya nahi?" Ledger card shows 1,200 to 1,400. |
| 5 | "Haan." | Confirms. "Done! Ramesh ka naya udhaar ₹1,400 hai." |
| 6 | "Ramesh ka udhaar?" | "Ramesh: ₹1,400 baki, 5 din se payment nahi." |

## Things that show the safety model

- **Misheard numbers.** Say "Maggi ke pandrah packets add kare, pachaas sahi?"
  and Dost asks "Pandrah ya pachaas?" instead of guessing. Nothing is written.
- **Over stock.** "500 Maggi bech do." is rejected: only 34 are in stock.
- **Over credit.** Paying more than the balance is rejected with the reason.
- **Offline.** In Settings, turn on Offline mode. A confirmed write is queued
  as "Pending, not sent" and re-confirmed when back online.

## Notes for the judges

- Replies are computed from stored data, never mocked. The domain layer under
  `src/core` has no framework and no network, so the business rules are
  unit-tested and can sit behind a real backend later.
- "Reset demo data" in Settings restores the seed so the walk-through is
  repeatable on demand.
- The acceptance checks (confirm to 34, cancel to 24, 15/50 writes nothing,
  over-stock rejected, credit to 1,400) run headlessly with `npm test`.
