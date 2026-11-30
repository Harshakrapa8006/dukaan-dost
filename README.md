# Dukaan Dost

A voice-first retail copilot for small kirana shops. A shopkeeper speaks to it in
Hindi, Hinglish, or Telugu — about stock, sales, and customer credit (udhaar) —
and it understands the intent, resolves the details, and keeps an accurate record.
Every write is confirmed by voice before it is saved.

The interface is a short conversation. The user says one thing, Dost answers in
one or two lines, and when a number is involved it asks for a verbal "yes" or
"no" before applying the change. This keeps the flow fast enough for a shop that
is being run by hand while customers are waiting.

Built for the Scaler x Wispr Flow "Build for Bharat" hackathon, Small Business track.

## What it does

- **Voice conversation.** A single microphone drives the whole loop. When Dost
  asks for confirmation, the microphone reopens on its own so the answer can be
  spoken instead of tapped. Text input and dictation are kept as quiet fallbacks.
- **Inventory.** Read stock and days-of-supply ("Maggi ke kitne packets bache
  hain?"), add stock, and record sales. Low-stock items are flagged and an
  order quantity is suggested.
- **Customer credit (udhaar).** Add outstanding credit, record payments, and
  read balances. Accounts that are over ₹2,000 or 30+ days overdue are flagged.
- **Safety.** A misheard number triggers a clarification ("Pandrah ya pachaas?")
  instead of a guess. Over-stock and over-balance writes are rejected with the
  reason. A pending write expires after two minutes and a fresh command cancels it.
- **Offline.** When the connection is down, writes are queued and re-confirmed
  when back online.
- **Multilingual.** Recognition and replies run in Hindi, Telugu, and English,
  with cross-language terms ("baki", "udhaar", "add cheyyi") understood
  regardless of the active language.

## Architecture

The app is split into a UI layer and a pure domain layer. The domain layer has no
framework, no network, and no side effects — it takes data and returns data — so
the business rules are unit-testable and can later sit behind a real backend
without changing.

```
src/
  core/        the "backend": NLU, tools, orchestrator, memory, responder, validator
    nlu/       deterministic parser (no LLM): normalisation, number words, aliases, intent
    tools/     get/adjust stock, record sale, add credit, record payment, low-stock, summary
    orchestrator.ts   routes an utterance to an intent and returns the reply + next state
  data/        seed data and the localStorage repository (write + read-back verify)
  voice/       swappable voice layers: Wispr Flow (default), Web Speech, Whisper, typed
  app/         useDukaan — the React glue that drives the pipeline
  ui/          screens, cards, and the conversation
```

Key behaviours live in `core/orchestrator.ts`. The `do`/`2` number collision and
the 15/50 ambiguity guard live in `core/nlu/numbers.ts` and `core/nlu/parser.ts`.

## Run it

With Docker (one command, no keys needed):

```bash
docker compose up  # http://localhost:3000
```

Or directly:

```bash
npm install
npm run dev        # http://localhost:5173
```

Build and check:

```bash
npm run build
npm run typecheck
npm test           # runs the smoke test against the acceptance scenarios
```

The smoke test drives the orchestrator through the four acceptance scenarios
(confirming an add reaches 34, cancelling keeps 24, a 15/50 conflict writes
nothing, and a ₹200 credit makes the balance ₹1,400) and prints PASS/FAIL.

## Voice layers

Wispr Flow is the default layer: it is a system-wide dictation app that types
straight into the focused input, and while a dictation session is on, whatever
lands in the box is sent through the same pipeline. Web Speech is the
in-browser live-mic fallback and works best in Chrome and Edge; Whisper and
typed input are the other options, switchable in Settings. The text input and
dictation fallbacks carry the same pipeline in any browser, so the flow works
without a microphone.

## Notes

- Data is stored in `localStorage`; "Reset demo data" in Settings restores the
  seed.
- The design system is a single CSS token sheet in `src/index.css` (warm paper
  surfaces, solid ink borders, a serif display face, one royal-blue accent, and
  semantic green/gold/red). Motion is CSS-only.
