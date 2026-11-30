/* ============================================================================
   Dukaan Dost — design artifact
   A working mini-engine that mirrors the production TS orchestrator 1:1:
   same reply strings, same guards, same 2-min expiry, offline queue, and
   "re-read after write" safety. Everything you feel here is what ships.
   ========================================================================== */
"use strict";

const $ = (id) => document.getElementById(id);

/* --------------------------------------------------------------------------
   1. SEED  (mirrors src/data/seed.ts)
   -------------------------------------------------------------------------- */
const SEED = {
  products: [
    { id: "maggi", name: "Maggi", aliases: ["chhota Maggi", "maggi 150"], unit: "pkt", stock: 24, reorder: 30, price: 14, daily: 8 },
    { id: "parleg", name: "Parle-G", aliases: ["Parleji", "parle g"], unit: "pkt", stock: 12, reorder: 20, price: 10, daily: 6 },
    { id: "atta", name: "Atta", aliases: ["aata"], unit: "kg", stock: 40, reorder: 15, price: 45, daily: 5 },
    { id: "rice", name: "Rice", aliases: ["chawal", "biyyam"], unit: "kg", stock: 80, reorder: 25, price: 60, daily: 7 },
    { id: "sugar", name: "Sugar", aliases: ["cheeni"], unit: "kg", stock: 30, reorder: 10, price: 45, daily: 4 },
    { id: "salt", name: "Salt", aliases: ["namak", "uppu"], unit: "pkt", stock: 25, reorder: 10, price: 28, daily: 2 },
    { id: "toor", name: "Toor Dal", aliases: ["kandi pappu", "toor"], unit: "kg", stock: 18, reorder: 8, price: 160, daily: 2 },
    { id: "oil", name: "Oil", aliases: ["tel", "nune"], unit: "L", stock: 20, reorder: 10, price: 140, daily: 3 },
    { id: "tea", name: "Tea", aliases: ["chai patti"], unit: "pkt", stock: 15, reorder: 6, price: 120, daily: 1 },
    { id: "milk", name: "Milk", aliases: ["doodh", "paalu"], unit: "pkt", stock: 10, reorder: 12, price: 30, daily: 9 },
    { id: "bread", name: "Bread", aliases: [], unit: "pkt", stock: 8, reorder: 6, price: 40, daily: 4 },
    { id: "soap", name: "Soap", aliases: ["sabun"], unit: "pc", stock: 35, reorder: 12, price: 35, daily: 3 },
    { id: "surf", name: "Surf Excel", aliases: ["surf"], unit: "pkt", stock: 14, reorder: 8, price: 70, daily: 2 },
    { id: "goodday", name: "Good Day", aliases: ["biscuit"], unit: "pkt", stock: 28, reorder: 10, price: 30, daily: 3 },
    { id: "colgate", name: "Colgate", aliases: ["toothpaste"], unit: "pc", stock: 9, reorder: 5, price: 55, daily: 1 },
  ],
  customers: [
    { id: "ramesh", name: "Ramesh", balance: 1200, daysUnpaid: 5 },
    { id: "sita", name: "Sita", balance: 2450, daysUnpaid: 8 },
    { id: "imran", name: "Imran", balance: 600, daysUnpaid: 45 },
    { id: "lakshmi", name: "Lakshmi", balance: 0, daysUnpaid: 2 },
    { id: "venkat", name: "Venkat", balance: 350, daysUnpaid: 10 },
  ],
  sales: [],
  activity: [],
};

/* --------------------------------------------------------------------------
   2. STATE + PERSISTENCE (mirrors src/data/repository.ts, with read-back)
   -------------------------------------------------------------------------- */
const KEY = "dd-artifact/v1";
function load() {
  try {
    const r = localStorage.getItem(KEY);
    if (r) return JSON.parse(r);
  } catch (_) {}
  const d = JSON.parse(JSON.stringify(SEED));
  localStorage.setItem(KEY, JSON.stringify(d));
  return d;
}
let DB = load();

// Write + re-read; only "Done" when the read-back matches (spec safety rule).
function commit(next) {
  localStorage.setItem(KEY, JSON.stringify(next));
  const back = JSON.parse(localStorage.getItem(KEY) || "null");
  if (JSON.stringify(back) !== JSON.stringify(next)) {
    DB = back; // fall back to what is actually there
    return false;
  }
  DB = next;
  return true;
}
function resetAll() {
  DB = JSON.parse(JSON.stringify(SEED));
  localStorage.setItem(KEY, JSON.stringify(DB));
  pending = null;
  renderAll();
  toast("Demo data reset", "ok");
}

/* --------------------------------------------------------------------------
   3. NUMBER + PRODUCT + CUSTOMER matching (mirrors src/core/nlu)
   -------------------------------------------------------------------------- */
const NUM = {
  // NB: "do" is intentionally NOT mapped — in commands it's the imperative
  // verb "kar do / likh do", not the quantity "2". Quantities arrive as digits.
  ek:1, teen:3, chaar:4, panch:5, paanch:5, chhe:6, saath:7, aath:8, aat:8,
  nau:9, das:10, gareh:11, barte:12, terte:13, chordeh:14, pandrah:15, pandar:15,
  chedeh:16, satreh:17, aatreh:18, unchai:19, vish:20, pachaas:50, chabbees:60,
  satta:70, attah:80, nauvah:90, sau:100,
  // Telugu romanizations
  naalu:1, randu:2, muru:3, nallu:4, aidhu:5, aaru:6, muddudu:7, ishtu:8, mvunu:9, naidu:10,
  padihenu:6,
};
function parseNumber(text) {
  const t = text.toLowerCase();
  const d = t.match(/\d+/);
  if (d) return { value: parseInt(d[0], 10), raw: d[0] };
  for (const w of t.split(/\s+/)) {
    const v = NUM[w.replace(/[^a-z0-9]/g, "")];
    if (v !== undefined) return { value: v, raw: w };
  }
  return null;
}

function norm(w) { return w.toLowerCase().replace(/[^a-z0-9\-]/g, ""); }
function lev(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      dp[i][j] = Math.min(dp[i-1][j]+1, dp[i][j-1]+1, dp[i-1][j-1] + (a[i-1]===b[j-1]?0:1));
  return dp[m][n];
}
function matchProduct(text) {
  const low = text.toLowerCase();
  let best = null;
  for (const p of DB.products) {
    const cands = [p.name, ...p.aliases].map(norm).filter(Boolean);
    for (const c of cands) {
      if (low.includes(c)) {
        const score = c === norm(p.name) ? 100 : 70;
        if (!best || score > best.score) best = { product: p, fuzzy: score < 60 };
        continue;
      }
      for (const tok of low.split(/\s+/)) {
        if (tok.length >= 3 && c.length >= 3 && lev(tok, c) <= 2 && Math.abs(tok.length - c.length) <= 2) {
          if (!best || 40 > best.score) best = { product: p, fuzzy: true };
        }
      }
    }
  }
  return best ? { product: best.product, fuzzy: best.fuzzy } : null;
}
function matchCustomer(text) {
  const low = text.toLowerCase();
  for (const c of DB.customers) if (low.includes(norm(c.name))) return c.id;
  return null;
}

// Detect a misheard-number conflict: two distinct number tokens in one line,
// e.g. "Maggi ke pandrah packets, pachaas sahi?" -> ["pandrah","pachaas"] -> 15 vs 50.
function numConflict(text) {
  const found = [];
  const t = text.toLowerCase();
  const digits = t.match(/\d+/g);
  if (digits) for (const d of digits) found.push(parseInt(d, 10));
  for (const w of t.split(/\s+/)) {
    const v = NUM[w.replace(/[^a-z0-9]/g, "")];
    if (v !== undefined) found.push(v);
  }
  const uniq = [...new Set(found)];
  return uniq.length >= 2 ? uniq : null; // null = no conflict
}

/* --------------------------------------------------------------------------
   4. GLOSSARY + PARSE (mirrors src/core/nlu/parser.ts)
   -------------------------------------------------------------------------- */
const GLOSSARY = {
  credit:      [/\bkhat[aeo]\b/i, /uda?har/i, /udha/i],
  balance:     [/\bbaki\b/i, /baaki/i, /bakiya/i],
  creditAdd:   [/rayandi/i, /rakandi/i, /\brayi\b/i, /rakhi/i],
  stockAdd:    [/\badd\b/i, /\bjod\b/i],
  do:          [/cheyyi/i, /chey\b/i],
  sale:        [/bech/i, /bich/i, /vikra/i, /ammanu/i, /ammani/i],
  pay:         [/\bdiye\b/i, /\bdijai\b/i, /dida\b/i, /dadi\b/i],
};
const has = (tag, t) => (GLOSSARY[tag] || []).some((r) => r.test(t));
const isConfirm = (t) => /^(haan|haa|yes|yeah|ha?n|avunu|chey|ok|okay|confirm)\b/i.test(t.trim());
const isCancel  = (t) => /^(nahi|na\b|no\b|nhi|nope|vaddu|cancel)\b/i.test(t.trim());

let lastIntent = null;
function parse(text) {
  const num = parseNumber(text);
  const prod = matchProduct(text);
  const cust = matchCustomer(text);
  const r = {
    intent: "unknown", lang: "hi", product: prod?.product, fuzzy: prod?.fuzzy,
    customerId: cust, qty: num?.value, amount: num?.value, raw: text.trim(),
  };
  // reply language follows the detected script (Telugu -> te, Devanagari -> hi)
  if (/[ఀ-౿]/.test(text)) r.lang = "te";
  else if (/[ऀ-ॿ]/.test(text)) r.lang = "hi";
  if (isConfirm(text)) { r.intent = "confirm"; return r; }
  if (isCancel(text))  { r.intent = "cancel"; return r; }

  // balance read
  if ((has("balance", text) && cust) || (cust && /kitne|kitna|baki/i.test(text))) { r.intent = "balance_read"; r.confidence = "high"; return r; }
  // credit add
  if (has("creditAdd", text) || (has("credit", text) && num && cust)) { r.intent = "credit_add"; r.amount = num?.value; return r; }
  // payment
  if (has("pay", text) && cust && num) { r.intent = "payment"; r.amount = num?.value; return r; }
  // sale
  if (has("sale", text) && prod && num) { r.intent = "sale"; r.qty = num.value; return r; }
  // stock add
  if (has("stockAdd", text) && prod && num) { r.intent = "stock_add"; r.qty = num.value; return r; }
  // low stock
  if (/khatam|reorder|low stock|kam pad/i.test(text)) { r.intent = "low_stock"; return r; }
  // sales summary
  if (/bikri|today|aaj/i.test(text) && !prod) { r.intent = "sales_summary"; return r; }
  // stock read / follow-up ("Maggi ke kitne packets bache?" / "Maggi enni unnayi?")
  if (prod && /kitne|kitna|bache|kitya|ennai|unnayi|left|how much/i.test(text)) {
    r.intent = "stock_read";
    return r;
  }
  // follow-up read with no keyword: "Aur Parle-G ka?" reuses last stock_read intent
  if (prod && lastIntent === "stock_read" && !num) { r.intent = "stock_read"; return r; }
  // noise
  if (text.trim().length < 2) { r.intent = "noise"; return r; }
  return r;
}

/* --------------------------------------------------------------------------
   5. RESPONDER (mirrors src/core/responder.ts — EXACT strings)
   -------------------------------------------------------------------------- */
const money = (n) => "₹" + n.toLocaleString("en-IN");
const UNIT = {
  hi: { pkt: "packets", kg: "kg", L: "litres", pc: "pcs" },
  te: { pkt: "ప్యాకెట్లు", kg: "కిలోలు", L: "లీటర్లు", pc: "పీసెస్" },
  en: { pkt: "packets", kg: "kg", L: "litres", pc: "pcs" },
};
const u = (l, unit) => UNIT[l][unit] ?? unit;
function daysLeft(p) { return p.daily <= 0 ? Infinity : Math.floor(p.stock / p.daily); }
const flagBalance = (b, d) => b > 2000 || (b > 0 && d >= 30);

const RESP = {
  stockRead(l, name, stock, unit, days) {
    if (l === "te") return `${stock} ప్యాకెట్లు ఉన్నాయి, సుమారు ${days} రోజులు వస్తాయి.`;
    if (l === "en") return `${name}: ${stock} ${u(l, unit)} left, about ${days} days.`;
    return `${stock} ${u(l, unit)} hain, lagbhag ${days} din chalenge.`;
  },
  confirmAdd(l, name, qty, unit, from, to) {
    if (l === "te") return `${name} ${qty} ${u(l, unit)} యాడ్ చేయాలా? అవును లేదా కాదు.`;
    if (l === "en") return `Add ${qty} ${u(l, unit)} of ${name}? ${from} to ${to}. Yes or no?`;
    return `${name} mein ${qty} ${u(l, unit)} add karun? Haan ya nahi?`;
  },
  doneAdd(l, name, from, to) {
    if (l === "te") return `అయింది! ${name} ${from} నుండి ${to}.`;
    if (l === "en") return `Done! ${name} went from ${from} to ${to}.`;
    return `Done! ${from} se ${to} (${name}).`;
  },
  cancelAdd(l, name, stock, unit) {
    if (l === "te") return `సరే, రద్దు చేశాను, ${name} ${stock} ${u(l, unit)} ఉన్నాయి.`;
    if (l === "en") return `Cancelled, ${name} stays at ${stock} ${u(l, unit)}.`;
    return `Cancel kar diya, ${name} ${stock} ${u(l, unit)} hi hai.`;
  },
  confirmSale(l, name, qty, unit) {
    if (l === "te") return `${qty} ${name} సేల్ రాయాలా? అవును లేదా కాదు.`;
    if (l === "en") return `Log ${qty} ${name} sold? Yes or no?`;
    return `${qty} ${name} ki sale likhun? Haan ya nahi?`;
  },
  doneSale(l, name, qty, remaining, unit) {
    if (l === "te") return `అయింది! ${qty} ${name} విక్రయించాయి, ${remaining} ${u(l, unit)} మిగిలాయి.`;
    if (l === "en") return `Done! Sold ${qty} ${name}, ${remaining} ${u(l, unit)} left.`;
    return `Done! ${qty} ${name} bik gaye, ab ${remaining} ${u(l, unit)} bache hain.`;
  },
  confirmCredit(l, name, amount) {
    if (l === "te") return `${name} ఖాతాలో ${money(amount)} బాకీ రాయాలా? అవును లేదా కాదు.`;
    if (l === "en") return `Add ${money(amount)} credit to ${name}? Yes or no?`;
    return `${name} ke khate mein ${money(amount)} udhaar likhun? Haan ya nahi?`;
  },
  doneCredit(l, name, newBalance) {
    if (l === "te") return `అయింది! ${name} బాకీ ఇప్పుడు ${money(newBalance)}.`;
    if (l === "en") return `Done! ${name}'s new balance is ${money(newBalance)}.`;
    return `Done! ${name} ka naya udhaar ${money(newBalance)} hai.`;
  },
  confirmPayment(l, name, amount) {
    if (l === "te") return `${name} నుండి ${money(amount)} వచ్చింది, రాయాలా? అవును లేదా కాదు.`;
    if (l === "en") return `Record ${money(amount)} payment from ${name}? Yes or no?`;
    return `${name} se ${money(amount)} mile, likhun? Haan ya nahi?`;
  },
  donePayment(l, name, remaining) {
    if (l === "te") return `అయింది! ఇప్పుడు ${money(remaining)} మిగిలింది.`;
    if (l === "en") return `Done! ${money(remaining)} remaining.`;
    return `Done! Ab ${money(remaining)} baki hai.`;
  },
  balanceRead(l, name, balance, days, flagged) {
    if (l === "te") return `${name} ${money(balance)} బాకీ, ${days} రోజులుగా చెల్లింపు లేదు${flagged ? " — జాగ్రత్త!" : "."}`;
    if (l === "en") return `${name}: ${money(balance)} due, unpaid ${days} days${flagged ? " — flagged." : "."}`;
    return `${name}: ${money(balance)} baki, ${days} din se payment nahi${flagged ? " — dhyan rahe!" : "."}`;
  },
  lowStock(l, items) {
    if (!items.length) {
      if (l === "te") return `స్టాక్ మంచి స్థితిలో ఉంది, ఏదీ పోర్డర్ చేయనవసరం లేదు.`;
      if (l === "en") return "Stock is healthy, nothing needs ordering.";
      return "Sab theek hai, abhi kuch order nahi karna.";
    }
    const top = items.slice(0, 3).map((i) => i.product.name).join(", ");
    if (l === "te") return `${items.length} అయిటమ్లు రీఓర్డర్ వద్ద/క్రింద: ${top}.`;
    if (l === "en") return `${items.length} items at/below reorder: ${top}.`;
    return `${items.length} item reorder point par ya niche: ${top}.`;
  },
  salesSummary(l, count, totalQty, totalValue) {
    if (l === "te") return `నేడు ${count} విక్రయాలు, ${totalQty} యూనిట్లు, ${money(totalValue)}.`;
    if (l === "en") return `Today: ${count} sales, ${totalQty} units, ${money(totalValue)}.`;
    return `Aaj ${count} bikriyan, ${totalQty} units, ${money(totalValue)}.`;
  },
  noise(l) {
    if (l === "te") return `వాయిస్ స్పష్టంగా లేదు, మళ్ళీ చెప్పండి.`;
    if (l === "en") return "Couldn't hear that clearly, please say it again.";
    return "Awaaz saaf nahi aayi, phir se bolein.";
  },
  yesNo(l) {
    if (l === "te") return `అవును లేదా కాదు అని చెప్పండి.`;
    if (l === "en") return "Please say yes or no.";
    return "Haan ya nahi bolein.";
  },
  bigNumber(l, n) {
    const g = String(n).split("").join("-");
    if (l === "te") return `${g}, తప్పు లేదా?`;
    if (l === "en") return `${g}, correct?`;
    return `${g}, sahi?`;
  },
  numAmbig(l, opts) {
    if (l === "te") return `మిగిలిన: ${opts.join(" లేదా ")}, ఏది?`;
    if (l === "en") return `${opts.join(", ")}, which one?`;
    return `${opts.join(" ya ")}, sahi?`;
  },
  rejectSale(l, name, stock) {
    if (l === "te") return `కాదు, ${name} దగ్గర కేవలం ${stock} ఉన్నాయి.`;
    if (l === "en") return `No, only ${stock} ${name} in stock.`;
    return `Nahi, sirf ${stock} ${name} hain.`;
  },
  rejectPay(l, name, balance) {
    if (l === "te") return `${name} బాకీ కేవలం ${money(balance)} మాత్రమే.`;
    if (l === "en") return `Only ${money(balance)} due from ${name}.`;
    return `${name} ka sirf ${money(balance)} baki hai.`;
  },
  rejectZero(l) {
    if (l === "te") return `మిగిలిన యూనిట్లు సున్నా లేదా రుణాత్మకం కాదు.`;
    if (l === "en") return "Quantity can't be zero or negative.";
    return "Matra zero ya negative nahi ho sakti.";
  },
  expired(l) {
    if (l === "te") return `సమయం ముగిసింది, మళ్ళీ చెప్పండి.`;
    if (l === "en") return "Timed out, please say it again.";
    return "Timeout ho gaya, phir se bolein.";
  },
  queueNote(l) {
    if (l === "te") return `ఆఫ్లైన్, పంపబడలేదు. ఆన్‌లైన్ అవ్వగానే ధృరికరించండి.`;
    if (l === "en") return "Offline, not sent. Reconfirm when online.";
    return "Offline, pending nahi gaya. Online hote hi confirm karein.";
  },
  cancel(l) {
    if (l === "te") return `సరే, రద్దు చేశాను.`;
    if (l === "en") return "Cancelled.";
    return "Cancel kar diya.";
  },
  doneOk(l) {
    if (l === "te") return `అయింది! ధృరికరించబడింది.`;
    if (l === "en") return "Done! Confirmed.";
    return "Done! Confirm ho gaya.";
  },
};

/* --------------------------------------------------------------------------
   6. ORCHESTRATOR (mirrors src/core/orchestrator.ts)
   -------------------------------------------------------------------------- */
let pending = null;      // the live PendingWrite
let pendingTimer = null; // countdown tick
const PENDING_TTL = 2 * 60 * 1000;
let offline = false;
let prefLang = "hi";

function mkPending(o) {
  const now = Date.now();
  return {
    id: "w" + now + Math.floor(Math.random() * 999),
    ...o,
    offline,
    createdAt: now,
    expiresAt: offline ? 0 : now + PENDING_TTL, // offline => no expiry
  };
}

function step(text) {
  const conflict = numConflict(text);
  if (conflict) {
    // misheard-number guard: change nothing, ask for clarification.
    setReply(RESP.numAmbig(prefLang, conflict.map((n) => String(n))), "warn");
    renderCard(null);
    return;
  }
  const parsed = parse(text);
  lastIntent = parsed.intent;
  const l = parsed.lang || prefLang;

  // ---------- a confirm/cancel while a write is pending ----------
  if (pending) {
    if (!pending.offline && Date.now() > pending.expiresAt && parsed.intent !== "noise") {
      const p = pending; pending = null; stopTimer();
      setReply(RESP.expired(l), "warn");
      renderCard(null);
      return;
    }
    if (parsed.intent === "confirm") { pending = null; stopTimer(); return handleConfirm(parsed); }
    if (parsed.intent === "cancel")  { const p = pending; pending = null; stopTimer(); return handleCancel(p); }
    // unclear answer -> keep the card until expiry
    setReply(RESP.yesNo(l), "warn");
    return;
  }

  // ---------- no pending write; a new command always cancels a pending one ----------
  switch (parsed.intent) {
    case "stock_read":
      lastIntent = "stock_read";
      if (parsed.product) {
        const p = parsed.product;
        setReply(RESP.stockRead(l, p.name, p.stock, p.unit, daysLeft(p)), "ok");
        renderStockCard(p);
      } else {
        setReply(RESP.yesNo(l), "warn");
      }
      return;
    case "stock_add":
      return startAdd(parsed, l);
    case "sale":
      return startSale(parsed, l);
    case "credit_add":
      return startCredit(parsed, l);
    case "payment":
      return startPayment(parsed, l);
    case "balance_read":
      return readBalance(parsed, l);
    case "low_stock":
      return lowStock(l);
    case "sales_summary":
      return summary(l);
    case "noise":
    case "unknown":
      setReply(RESP.noise(l), "warn");
      renderCard(null);
      return;
  }
}

function startAdd(parsed, l) {
  const p = parsed.product, qty = parsed.qty;
  if (!p || !qty) return setReply(RESP.noise(l), "warn");
  if (qty <= 0) return setReply(RESP.rejectZero(l), "error");
  if (qty > 100) return setReply(RESP.bigNumber(l, qty), "warn"); // "1-5-0, sahi?" first
  const from = p.stock, to = from + qty;
  pending = mkPending({
    intent: "stock_add", payload: { productId: p.id, qty },
    preview: `${p.name}  ${from} → ${to}`,
    spoken: RESP.confirmAdd(l, p.name, qty, p.unit, from, to),
  });
  setReply(pending.spoken, "confirm");
  renderPendingCard(pending, p, from, to);
  startTimer();
}

function startSale(parsed, l) {
  const p = parsed.product, qty = parsed.qty;
  if (!p || !qty) return setReply(RESP.noise(l), "warn");
  if (qty > p.stock) { setReply(RESP.rejectSale(l, p.name, p.stock), "error"); renderStockCard(p); return; }
  pending = mkPending({
    intent: "sale", payload: { productId: p.id, qty },
    preview: `${p.name}  −${qty}  (stock ${p.stock} → ${p.stock - qty})`,
    spoken: RESP.confirmSale(l, p.name, qty, p.unit),
  });
  setReply(pending.spoken, "confirm");
  renderPendingCard(pending, p, p.stock, p.stock - qty);
  startTimer();
}

function startCredit(parsed, l) {
  const amount = parsed.amount;
  const cust = DB.customers.find((c) => c.id === parsed.customerId);
  if (!cust || !amount) { setReply(RESP.noise(l), "warn"); return; }
  pending = mkPending({
    intent: "credit_add", payload: { customerId: cust.id, amount },
    preview: `${cust.name}  +${money(amount)}`,
    spoken: RESP.confirmCredit(l, cust.name, amount),
  });
  setReply(pending.spoken, "confirm");
  renderPendingCreditCard(pending, cust, cust.balance, cust.balance + amount);
  startTimer();
}

function startPayment(parsed, l) {
  const amount = parsed.amount;
  const cust = DB.customers.find((c) => c.id === parsed.customerId);
  if (!cust || !amount) return setReply(RESP.noise(l), "warn");
  if (amount > cust.balance) { setReply(RESP.rejectPay(l, cust.name, cust.balance), "error"); return; }
  pending = mkPending({
    intent: "payment", payload: { customerId: cust.id, amount },
    preview: `${cust.name}  −${money(amount)}`,
    spoken: RESP.confirmPayment(l, cust.name, amount),
  });
  setReply(pending.spoken, "confirm");
  renderPendingCreditCard(pending, cust, cust.balance, cust.balance - amount);
  startTimer();
}

function readBalance(parsed, l) {
  const cust = DB.customers.find((c) => c.id === parsed.customerId);
  if (!cust) return setReply(RESP.noise(l), "warn");
  const flagged = flagBalance(cust.balance, cust.daysUnpaid);
  setReply(RESP.balanceRead(l, cust.name, cust.balance, cust.daysUnpaid, flagged), flagged ? "warn" : "ok");
  renderLedgerCard(cust);
}
function lowStock(l) {
  const items = DB.products
    .filter((p) => p.stock <= p.reorder)
    .map((p) => ({ product: p, orderQty: 2 * p.reorder - p.stock }));
  setReply(RESP.lowStock(l, items), items.length ? "warn" : "ok");
  renderLowCard(items);
}
function summary(l) {
  const t = new Date().toISOString().slice(0, 10);
  const ts = DB.sales.filter((s) => s.at === t);
  const totalQty = ts.reduce((a, s) => a + s.qty, 0);
  const totalValue = ts.reduce((a, s) => a + (DB.products.find((p) => p.id === s.productId)?.price || 0) * s.qty, 0);
  setReply(RESP.salesSummary(l, ts.length, totalQty, totalValue), "ok");
}

function handleConfirm(parsed) {
  const l = prefLang;
  const { intent, payload } = pending || {};
  const pid = payload.productId, cid = payload.customerId;
  const qty = payload.qty, amount = payload.amount;
  const prod = DB.products.find((p) => p.id === pid);
  const cust = DB.customers.find((c) => c.id === cid);

  let newDB = null, ok = true;
  switch (intent) {
    case "stock_add":
      if (qty <= 0) { ok = false; break; }
      newDB = JSON.parse(JSON.stringify(DB));
      newDB.products.find((p) => p.id === pid).stock += qty;
      break;
    case "sale":
      if (qty > prod.stock) { ok = false; break; }
      newDB = JSON.parse(JSON.stringify(DB));
      newDB.products.find((p) => p.id === pid).stock -= qty;
      newDB.sales.push({ productId: pid, qty, at: new Date().toISOString().slice(0, 10), ts: Date.now() });
      newDB.activity.unshift({ kind: "sale", text: `Bikri: ${qty} ${prod.name}`, sub: `ab ${prod.stock - qty} bache` });
      break;
    case "credit_add":
      if (amount <= 0) { ok = false; break; }
      newDB = JSON.parse(JSON.stringify(DB));
      newDB.customers.find((c) => c.id === cid).balance += amount;
      newDB.activity.unshift({ kind: "credit", text: `Udhaar: ${cust.name} +${money(amount)}`, sub: `naya balance ${money(cust.balance + amount)}` });
      break;
    case "payment":
      if (amount > cust.balance) { ok = false; break; }
      newDB = JSON.parse(JSON.stringify(DB));
      newDB.customers.find((c) => c.id === cid).balance -= amount;
      newDB.customers.find((c) => c.id === cid).daysUnpaid = 0;
      newDB.activity.unshift({ kind: "pay", text: `Jama: ${cust.name} ${money(amount)}`, sub: `ab ${money(cust.balance - amount)} baki` });
      break;
  }

  if (!ok) { setReply(intent === "sale" ? RESP.rejectSale(l, prod.name, prod.stock) : RESP.rejectZero(l), "error"); pending = null; return; }

  const matched = commit(newDB);   // read-back safety
  if (matched) {
    switch (intent) {
      case "stock_add": setReply(RESP.doneAdd(l, prod.name, prod.stock - qty, prod.stock), "ok"); break;
      case "sale":      setReply(RESP.doneSale(l, prod.name, qty, prod.stock - qty, prod.unit), "ok"); break;
      case "credit_add":setReply(RESP.doneCredit(l, cust.name, cust.balance + amount), "ok"); break;
      case "payment":   setReply(RESP.donePayment(l, cust.name, cust.balance - amount), "ok"); break;
    }
  } else {
    setReply(RESP.doneOk(l), "warn");
  }
  pending = null;
  renderAll();
  // "Done" moment: show the check overlay, flash the card number.
  showDone();
}

function handleCancel(p) {
  const l = prefLang;
  const cid = p.payload.customerId, pid = p.payload.productId;
  const cust = DB.customers.find((c) => c.id === cid);
  const prod = DB.products.find((x) => x.id === pid);
  if (cust) {
    setReply(`${RESP.cancel(l)} ${cust.name} ${money(cust.balance)} hi hai.`, "ok");
    renderLedgerCard(cust);
  } else if (prod) {
    setReply(RESP.cancelAdd(l, prod.name, prod.stock, prod.unit), "ok");
    renderStockCard(prod);
  } else {
    setReply(RESP.cancel(l), "ok");
  }
  renderAll();
}

/* --------------------------------------------------------------------------
   7. RENDER helpers
   -------------------------------------------------------------------------- */
function setReply(text, tone) {
  const r = $("reply");
  r.className = "reply " + tone;
  r.innerHTML = text.replace(/(₹[\d,]+|\d+(?: packets| kg| litres| pcs)?)/g, `<span class="num">$1</span>`);
  if (tone === "confirm") r.classList.add("speaking");
  speak(text);
}
function renderCard(c) {
  const slot = $("cardSlot");
  slot.innerHTML = "";
  if (c) slot.appendChild(c);
}
function el(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

function stockCard(p, opts = {}) {
  const d = daysLeft(p);
  const low = p.stock <= p.reorder;
  return el(`
    <div class="card rise" style="margin-top:14px;">
      <div class="card-label">Stock
        ${low ? `<span class="flag">Reorder</span>` : ""}
      </div>
      <div style="display:flex;align-items:baseline;gap:8px;">
        <div class="stock-name">${p.name}</div>
        <div class="stock-unit">per ${p.unit} · ${money(p.price)}</div>
      </div>
      <div class="stock-days">
        <div class="n ${low ? "low" : ""}">${p.stock}</div>
        <div>
          <div class="l">${p.unit === "pkt" ? "packets" : p.unit} in hand</div>
          <div class="l" style="color:var(--ink-3);font-size:11.5px;">~${d === Infinity ? "—" : d} din chalenge</div>
        </div>
      </div>
      <div class="stock-grid">
        <div class="stat"><div class="k">Reorder point</div><div class="v">${p.reorder} <small>${p.unit}</small></div></div>
        <div class="stat"><div class="k">Avg / din</div><div class="v">${p.daily} <small>${p.unit}</small></div></div>
      </div>
      ${low ? `<button class="btn btn-yes" data-add="${p.id}" style="width:100%;">Order ${2 * p.reorder - p.stock} ${p.unit} now</button>` : ""}
    </div>`);
}

function pendingCard(p, prod, from, to, kind) {
  const isCredit = kind === "credit";
  return el(`
    <div class="card rise" style="margin-top:14px;" data-pending data-kind="${kind}">
      <div class="timer" data-timer>
        <svg viewBox="0 0 34 34"><circle class="bg" cx="17" cy="17" r="15"/><circle class="fg" cx="17" cy="17" r="15"/></svg>
        <span class="tt">2:00</span>
      </div>
      <div class="card-label">${isCredit ? "Udhaar" : "Stock write"}${p.offline ? `<span class="flag">Offline — pending</span>` : ""}</div>
      <div class="pending-top">
        <div class="pending-ic">
          ${isCredit
            ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="4" y="4" width="16" height="16" rx="3"/><line x1="8" y1="10" x2="16" y2="10"/><line x1="8" y1="14" x2="13" y2="14"/></svg>`
            : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>`}
        </div>
        <div style="flex:1;">
          <div class="pending-title">${prod ? prod.name : ""} · confirm to apply</div>
          <div class="pending-sub">${p.preview}</div>
        </div>
      </div>
      <div class="pending-num">
        <span class="flip in">${from}</span>
        <span class="arrow">→</span>
        <span class="new flip in">${to}</span>
      </div>
      <div class="pending-q">${p.spoken}</div>
      <div class="pending-actions">
        <button class="btn btn-no" data-act="cancel">Nahi <span class="sub">Cancel</span></button>
        <button class="btn btn-yes" data-act="confirm">Haan <span class="sub">Confirm</span></button>
      </div>
    </div>`);
}

function renderPendingCard(p, prod, from, to) { renderCard(pendingCard(p, prod, from, to, "stock")); wirePending(); }
function renderPendingCreditCard(p, cust, from, to) {
  const card = pendingCard(p, { name: cust.name }, from, to, "credit");
  const pn = card.querySelector(".pending-num");
  pn.innerHTML = `<span class="flip in">${money(from)}</span><span class="arrow">→</span><span class="new flip in">${money(to)}</span>`;
  renderCard(card); wirePending();
}

function renderStockCard(p) { const c = stockCard(p); wireAddOrder(c); renderCard(c); }
function renderLedgerCard(cust) {
  const flagged = flagBalance(cust.balance, cust.daysUnpaid);
  const c = el(`
    <div class="card rise" style="margin-top:14px;">
      <div class="card-label">Khata · ${cust.name}
        ${flagged ? `<span class="flag">Flagged</span>` : ""}
      </div>
      <div style="display:flex;align-items:baseline;gap:8px;">
        <div class="stock-name" style="color:${cust.balance > 0 ? "var(--maroon)" : "var(--ok)"};">${money(cust.balance)}</div>
        <div class="stock-unit">baki</div>
      </div>
      <div class="stock-grid">
        <div class="stat"><div class="k">Days unpaid</div><div class="v">${cust.daysUnpaid} <small>din</small></div></div>
        <div class="stat"><div class="k">Status</div><div class="v" style="font-size:15px;color:${flagged ? "var(--warn)" : "var(--ok)"};">${flagged ? "Attention" : "Clear"}</div></div>
      </div>
    </div>`);
  renderCard(c);
}
function renderLowCard(items) {
  if (!items.length) return;
  const c = el(`
    <div class="card rise" style="margin-top:14px;">
      <div class="card-label">Reorder list · ${items.length} item</div>
      ${items.map((i) => `
        <div class="lorow">
          <div><div class="n">${i.product.name}</div><div class="m">${i.product.stock} ${i.product.unit} · reorder ${i.product.reorder}</div></div>
          <div class="o">Order ${i.orderQty}</div>
        </div>`).join("")}
    </div>`);
  renderCard(c);
}

function wirePending() {
  document.querySelectorAll("[data-pending] [data-act]").forEach((b) => {
    b.onclick = () => {
      const act = b.dataset.act;
      $("input").value = "";
      if (act === "confirm") step("haan"); else step("nahi");
    };
  });
}
function wireAddOrder(c) {
  const b = c.querySelector("[data-add]");
  if (b) b.onclick = () => { run("add " + (2 * b.closest(".card").querySelector(".stat .v").textContent)); };
}

/* --------------------------------------------------------------------------
   8. COUNTDOWN (2 min) + quick-expire
   -------------------------------------------------------------------------- */
function startTimer() {
  stopTimer();
  const card = document.querySelector("[data-pending]");
  const timerEl = card?.querySelector("[data-timer]");
  const fg = timerEl?.querySelector(".fg");
  const tt = timerEl?.querySelector(".tt");
  if (!timerEl || !pending || pending.offline) {
    if (timerEl) { timerEl.style.display = "none"; }
    return;
  }
  timerEl.style.display = "";
  const C = 2 * Math.PI * 15;
  if (fg) { fg.style.strokeDasharray = C; }
  const tick = () => {
    if (!pending) return;
    const left = Math.max(0, pending.expiresAt - Date.now());
    const s = Math.ceil(left / 1000);
    if (tt) tt.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    if (fg) fg.style.strokeDashoffset = C * (1 - left / PENDING_TTL);
    if (left <= 0) {
      pending = null; stopTimer();
      timerEl.classList.add("exp");
      setReply(RESP.expired(prefLang), "warn");
      renderCard(null);
      return;
    }
    pendingTimer = setTimeout(tick, 250);
  };
  tick();
}
function stopTimer() { if (pendingTimer) { clearTimeout(pendingTimer); pendingTimer = null; } }
function quickExpire() { if (pending) { pending.expiresAt = Date.now() + 1500; } }

/* --------------------------------------------------------------------------
   9. TTS (mic off while speaking)
   -------------------------------------------------------------------------- */
let ttsOn = true;
function speak(text) {
  const r = $("reply");
  if (!("speechSynthesis" in window) || !ttsOn) { r.classList.remove("speaking"); return; }
  r.classList.add("speaking");
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = prefLang === "te" ? "te-IN" : prefLang === "en" ? "en-IN" : "hi-IN";
    u.rate = 1.02;
    u.onend = () => r.classList.remove("speaking");
    u.onerror = () => r.classList.remove("speaking");
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch (_) { r.classList.remove("speaking"); }
}

/* --------------------------------------------------------------------------
   10. MICROPHONE (simulated) — tap -> "listening" -> picks a sample line
   -------------------------------------------------------------------------- */
const SAMPLES = [
  "Maggi ke kitne packets bache hain?",
  "Aur Parle-G ka?",
  "Maggi ke 10 packets add kar do.",
  "2 Parle-G bech diye.",
  "Ramesh ka 200 udhaar likh do.",
  "Ramesh ne 100 diye.",
];
let listening = false;
function toggleMic() {
  const wrap = $("micWrap");
  if (!listening) {
    listening = true;
    wrap.classList.add("listening");
    $("micHint").innerHTML = `Sun raha hoon… <small>say a command</small>`;
    $("heardBox").classList.add("active");
    // simulate a live interim transcript, then a final one
    const line = SAMPLES[Math.floor(Math.random() * SAMPLES.length)];
    let i = 0;
    const interim = setInterval(() => {
      i += 3;
      $("heardText").textContent = line.slice(0, i);
      if (i >= line.length) {
        clearInterval(interim);
        $("heardText").textContent = line;
        setTimeout(() => {
          listening = false;
          wrap.classList.remove("listening");
          $("heardBox").classList.remove("active");
          $("micHint").innerHTML = `Heard: <b style="color:var(--ink)">${line}</b><small>tap to speak again</small>`;
          run(line, "voice");
        }, 700);
      }
    }, 110);
  } else {
    listening = false;
    wrap.classList.remove("listening");
    $("heardBox").classList.remove("active");
  }
}

/* --------------------------------------------------------------------------
   11. INPUT PIPELINE
   -------------------------------------------------------------------------- */
function run(text, via = "text") {
  if (!text || !text.trim()) return;
  $("heardText").textContent = text;
  if (via === "voice") $("heardBox").classList.add("active");
  step(text.trim());
}

/* --------------------------------------------------------------------------
   12. LISTS (Inventory / Udhaar / Activity)
   -------------------------------------------------------------------------- */
function renderInventory() {
  const list = $("invList");
  list.innerHTML = "";
  for (const p of DB.products) {
    const low = p.stock <= p.reorder;
    const c = el(`
      <div class="row ${low ? "flagged" : ""}">
        <div class="avatar">${p.name[0]}</div>
        <div class="who">
          <div class="nm">${p.name} ${low ? `<span class="pill-low">LOW</span>` : ""}</div>
          <div class="mm">${p.stock} ${p.unit} · reorder ${p.reorder} · ${money(p.price)}</div>
        </div>
        <div class="amt">${daysLeft(p) === Infinity ? "—" : daysLeft(p)}<small>din</small></div>
      </div>`);
    list.appendChild(c);
  }
}
function renderUdhaar() {
  const list = $("udList");
  list.innerHTML = "";
  for (const c of DB.customers) {
    const flagged = flagBalance(c.balance, c.daysUnpaid);
    const r = el(`
      <div class="row ${flagged ? "flagged" : ""}">
        <div class="avatar ${flagged ? "flagged" : ""}">${c.name[0]}</div>
        <div class="who">
          <div class="nm">${c.name} ${flagged ? `<span class="pill-low">FLAG</span>` : ""}</div>
          <div class="mm">${c.daysUnpaid} din se${c.balance ? " · payment nahi" : " · clear"}</div>
        </div>
        <div class="amt ${c.balance > 0 ? "due" : "zero"}">${money(c.balance)}<small>${c.balance > 0 ? "baki" : "clear"}</small></div>
      </div>`);
    list.appendChild(r);
  }
}
function renderActivity() {
  const feed = $("feed");
  const items = DB.activity.length ? DB.activity : [];
  feed.innerHTML = items.length
    ? items.map((a) => `
      <div class="fe ${a.kind}">
        <div class="fdot"></div>
        <div class="fbody">
          <div class="ft">${a.text}</div>
          <div class="fm">${a.sub}</div>
        </div>
      </div>`).join("")
    : `<div class="tab-sub" style="margin-top:6px;">Abhi kuch nahi log hua aaj.<br/>Mic dabayein ya demo chip tap karein.</div>`;
  if (offline) {
    feed.innerHTML += `<div class="queue-note"><b>Offline.</b> Naye entries “Pending, not sent” queue hote hain — online hote hi re-confirm honge.</div>`;
  }
}
function updateHome() {
  const t = new Date().toISOString().slice(0, 10);
  const ts = DB.sales.filter((s) => s.at === t);
  const val = ts.reduce((a, s) => a + (DB.products.find((p) => p.id === s.productId)?.price || 0) * s.qty, 0);
  const count = ts.reduce((a, s) => a + s.qty, 0);
  $("todaySales").innerHTML = money(val) + (count ? ` <small>· ${count} items</small>` : "");
  const low = DB.products.filter((p) => p.stock <= p.reorder);
  $("lowCount").textContent = String(low.length);
  // "needs reorder" = attention (warn/gold), not an error (red).
  $("lowTile").classList.toggle("attn", low.length > 0);
  $("lowTile").querySelector(".k").textContent = low.length ? "Reorder zaroori" : "Sab theek";
  $("stockBadgeTxt").textContent = low.length ? `${low.length} low` : "Stock ok";
  $("stockBadge").className = "badge " + (low.length ? "warn" : "");
}
function renderAll() {
  renderInventory();
  renderUdhaar();
  renderActivity();
  updateHome();
}

/* --------------------------------------------------------------------------
   13. DONE overlay + toast
   -------------------------------------------------------------------------- */
let doneTimer = null;
function showDone() {
  const d = $("done");
  d.classList.add("show");
  clearTimeout(doneTimer);
  doneTimer = setTimeout(() => d.classList.remove("show"), 1100);
}
let toastTimer = null;
function toast(msg, tone) {
  const t = $("toast");
  t.textContent = msg;
  t.className = "toast show" + (tone ? " " + tone : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 1900);
}

/* --------------------------------------------------------------------------
   14. WIRING
   -------------------------------------------------------------------------- */
function buildChips() {
  const chips = [
    { l: "Maggi ke kitne packets bache hain?", c: "hi" },
    { l: "Aur Parle-G ka?", c: "hi" },
    { l: "Maggi ke 10 packets add kar do.", c: "hi" },
    { l: "2 Parle-G bech diye.", c: "hi" },
    { l: "Ramesh ka 200 udhaar likh do.", c: "hi" },
    { l: "Maggi enni unnayi?", c: "te", lang: "te" },
    { l: "Maggi 10 add cheyyi", c: "te", lang: "te" },
    { l: "Ramesh pandrah ke 15, pachaas? sahi?", c: "wa", conflict: true },
  ];
  const wrap = $("chips");
  wrap.innerHTML = "";
  for (const ch of chips) {
    const b = el(`<button class="chip ${ch.c}"><span class="cdot"></span>${ch.l}</button>`);
    b.onclick = () => {
      if (ch.lang) {
        // real recognition would switch the toggle; mirror that.
        prefLang = ch.lang;
        document.querySelectorAll("#langSeg button").forEach((x) => {
          x.classList.remove("on", "maroon");
          if (x.dataset.l === ch.lang) { x.classList.add("on"); if (ch.lang === "hi") x.classList.add("maroon"); }
        });
      }
      $("input").value = ch.l;
      run(ch.l, "chip");
      scrollHome();
    };
    wrap.appendChild(b);
  }
}
function scrollHome() {
  switchTab("home");
}

function renderChips() { buildChips(); }

// tabs
const TABS = ["home", "inventory", "udhaar", "activity", "settings"];
function switchTab(name) {
  TABS.forEach((t) => {
    $("panel-" + t).classList.toggle("active", t === name);
  });
  document.querySelectorAll("#nav button").forEach((b, i) => b.classList.toggle("on", TABS[i] === name));
  const idx = TABS.indexOf(name);
  $("navInd").style.transform = `translateX(${idx * 100}%)`;
  $("scroll").scrollTop = 0;
  // re-trigger panel animation
  const p = $("panel-" + name);
  p.style.animation = "none"; void p.offsetWidth; p.style.animation = "";
}

// done overlay close on tap
$("done").onclick = () => $("done").classList.remove("show");

// events
$("micBtn").onclick = toggleMic;
$("input").onkeydown = (e) => { if (e.key === "Enter") { const v = e.target.value; e.target.value = ""; run(v, "text"); } };
$("sendBtn").onclick = () => { const v = $("input").value; $("input").value = ""; run(v, "text"); };

// Wispr Flow dictation model: the extension types the dictated text straight
// into a focused input. Here we simulate it — tap the mic chip, focus the box,
// "type" a phrase in, show the Dictating… indicator, then run the pipeline.
const DICTATE_LINES = [
  "Maggi ke 10 packets add kar do.",
  "Ramesh ka 200 udhaar likh do.",
  "2 Parle-G bech diye.",
  "Maggi enni unnayi?",
];
let dictating = false;
function dictation() {
  if (dictating) { dictating = false; $("dictate").classList.remove("on"); $("dictateInd").classList.remove("show"); return; }
  dictating = true;
  $("dictate").classList.add("on");
  const box = $("input");
  box.focus();
  box.value = "";
  $("dictateInd").classList.add("show");
  const line = DICTATE_LINES[Math.floor(Math.random() * DICTATE_LINES.length)];
  let i = 0;
  const type = setInterval(() => {
    i++;
    box.value = line.slice(0, i);
    $("heardText").textContent = line.slice(0, i);
    if (i >= line.length) {
      clearInterval(type);
      setTimeout(() => {
        dictating = false;
        $("dictate").classList.remove("on");
        $("dictateInd").classList.remove("show");
        $("heardBox").classList.add("active");
        $("heardText").textContent = line;
        run(line, "wispr");
      }, 320);
    }
  }, 55);
}
$("dictate").onclick = dictation;
document.querySelectorAll("#nav button").forEach((b) => (b.onclick = () => switchTab(b.dataset.tab)));
$("resetBtn").onclick = () => { resetAll(); };
$("offlineToggle").onclick = (e) => {
  offline = !offline;
  e.currentTarget.classList.toggle("on", offline);
  const nb = $("netBadge");
  nb.className = "badge " + (offline ? "warn" : "");
  nb.innerHTML = `<span class="dot"></span>${offline ? "Offline" : "Online"}`;
  pending = null; stopTimer(); renderCard(null);
  setReply(offline ? "Offline mode — writes queue honge, online par re-confirm." : "Online — sab save hoga.", "info");
  renderAll();
};
$("ttsToggle").onclick = (e) => {
  ttsOn = !ttsOn;
  e.currentTarget.classList.toggle("on", ttsOn);
  toast(ttsOn ? "Voice replies on" : "Voice replies off");
};
document.querySelectorAll("[data-vl]").forEach((b) => (b.onclick = () => {
  document.querySelectorAll("[data-vl]").forEach((x) => x.classList.remove("on"));
  b.classList.add("on");
  const lbl = { webspeech: "Web Speech", wispr: "Wispr Flow", whisper: "Whisper (offline)", typed: "Typed" }[b.dataset.vl];
  toast(`Voice layer: ${lbl}`);
}));
document.querySelectorAll("#langSeg button").forEach((b) => (b.onclick = () => {
  document.querySelectorAll("#langSeg button").forEach((x) => x.classList.remove("on", "maroon"));
  b.classList.add("on");
  if (b.dataset.l === "hi") b.classList.add("maroon");
  prefLang = b.dataset.l;
  setReply("Language: " + (prefLang === "te" ? "తెలుగు" : prefLang === "en" ? "English" : "हिंदी") + ". Replies ab isi me honge.", "info");
}));
$("themeToggle").onclick = () => {
  const cur = document.documentElement.getAttribute("data-theme");
  document.documentElement.setAttribute("data-theme", cur === "dark" ? "light" : "dark");
};

// boot
renderChips();
renderAll();
switchTab("home");

// deep-link: ?tab=…&theme=…&do=<command> (&confirm=1 to also approve the write)
(function applyDeepLink() {
  const q = new URLSearchParams(location.search);
  const tab = q.get("tab");
  if (tab && TABS.includes(tab)) switchTab(tab);
  const theme = q.get("theme");
  if (theme === "dark" || theme === "light") document.documentElement.setAttribute("data-theme", theme);
  const doCmd = q.get("do");
  if (doCmd) {
    // run after first paint so the card + timers render for the screenshot
    setTimeout(() => {
      run(decodeURIComponent(doCmd), "chip");
      if (q.get("confirm") === "1") setTimeout(() => step("haan"), 1400);
    }, 400);
  }
})();
