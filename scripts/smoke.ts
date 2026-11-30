// Smoke test: drives the pure orchestrator through the spec's acceptance
// tests. No browser, no localStorage — the "backend" logic only.
//
//   npx tsx scripts/smoke.ts

import { step } from "../src/core/orchestrator";
import { createMemory, recordTurn } from "../src/core/memory";
import { seedData } from "../src/data/seed";
import type { PendingWrite } from "../src/core/domain/types";
import { parse } from "../src/core/nlu/parser";

let failures = 0;
function ok(name: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : ` — ${detail}`}`);
  if (!cond) failures++;
}

// A tiny harness that mirrors the reducer: run a command, then a confirm, and
// hand the resulting nextData back so the flow is complete.
function run(cmds: string[], initial = seedData()) {
  let data = initial;
  let mem = createMemory();
  let pending: PendingWrite | null = null;
  for (const c of cmds) {
    const s = step(data, mem, c, { pending, offline: false, prefLang: "hi" });
    const parsed = parse(c, {
      products: data.products,
      customers: data.customers,
      language: "hi",
      lastProduct: mem.lastProduct,
      lastIntent: mem.lastIntent,
    });
    mem = recordTurn(mem, { text: c, language: parsed.language, ts: Date.now(), via: "typed" }, parsed);
    if (s.pending) pending = s.pending;
    if (s.nextData) {
      data = s.nextData;
      pending = null;
    }
  }
  return { data, pending };
}

const stock = (data: ReturnType<typeof seedData>, id: string) => data.products.find((p) => p.id === id)!.stock;

// --- 1) Add 10 Maggi -> "haan" gives 34; "nahi" stays 24 -----------------
{
  const yes = run(["Maggi ke 10 packets add kar do.", "haan"]);
  ok("add-then-confirm -> 34", stock(yes.data, "maggi") === 34, `got ${stock(yes.data, "maggi")}`);

  const no = run(["Maggi ke 10 packets add kar do.", "nahi"]);
  ok("add-then-cancel -> 24", stock(no.data, "maggi") === 24, `got ${stock(no.data, "maggi")}`);
}

// --- 2) 15/50 conflict changes nothing -----------------------------------
{
  const before = seedData();
  const r = run(["Maggi ke pandrah packets add kare, pachaas sahi?"]);
  ok("15/50 conflict writes nothing", stock(r.data, "maggi") === stock(before, "maggi"), `stock changed to ${stock(r.data, "maggi")}`);
}

// --- 3) Selling 500 Maggi rejected ---------------------------------------
{
  const r = run(["500 Maggi bech do.", "haan"]);
  // over-stock: the confirm must be rejected, stock unchanged from seed (24).
  ok("over-stock sale rejected", stock(r.data, "maggi") === 24, `got ${stock(r.data, "maggi")}`);
}

// --- 4) Ramesh ₹200 credit -> ₹1,400 -------------------------------------
{
  const r = run(["Ramesh ka 200 udhaar likh do.", "haan"]);
  const bal = r.data.customers.find((c) => c.id === "ramesh")!.balance;
  ok("credit add -> 1400", bal === 1400, `got ${bal}`);
}

console.log(`\n${failures === 0 ? "All checks passed" : `${failures} check(s) failed`}`);
process.exit(failures === 0 ? 0 : 1);
