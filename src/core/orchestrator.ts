// Orchestrator — the pipeline. Input line -> ParseResult (NLU) -> intent ->
// ToolLayer -> ValidatorResponder -> Reply + card + optional pending write.
// The app's reducer just wires this to state; all decisions live here.

import type {
  AppData, Card, Intent, Lang, ParseResult, PendingWrite,
} from "./domain/types";
import type { Memory } from "./memory";
import { parse } from "./nlu/parser";
import * as tools from "./tools";
import { responder } from "./responder";
import { matchCustomer } from "./nlu/normalize";

export interface Step {
  reply: string;
  tone: "ok" | "confirm" | "warn" | "error" | "info";
  lang: Lang;
  card?: Card;
  pending?: PendingWrite; // set when a write awaits confirmation
  guardNumber?: number;
  nextData?: AppData; // when a confirmed write mutated data; reducer persists it
  applied?: boolean; // true once nextData has been written + verified
}

export interface OrchestratorState {
  pending: PendingWrite | null;
  offline: boolean;
  prefLang: Lang; // recognition + reply language (hi | te | en)
}

const PENDING_TTL = 2 * 60 * 1000; // 2 min

export function step(
  data: AppData,
  mem: Memory,
  text: string,
  state: OrchestratorState,
): Step {
  const parsed = parse(text, {
    products: data.products,
    customers: data.customers,
    language: state.prefLang, // detection falls back to the toggle
    lastProduct: mem.lastProduct,
    lastIntent: mem.lastIntent,
  });
  const lang = parsed.language;

  // A NEW command (anything actionable) while a write is pending cancels the
  // pending write and proceeds ("new commands cancel pending writes").
  const NEW_INTENT: Intent[] = [
    "stock_read", "stock_add", "sale", "credit_add",
    "payment", "balance_read", "low_stock", "sales_summary",
  ];
  const isNewCommand = NEW_INTENT.includes(parsed.intent);

  // ---- A confirm/cancel/unclear arrives while a write is pending. -------
  if (state.pending && !isNewCommand) {
    const p = state.pending;
    if (!p.offline && p.expiresAt && Date.now() > p.expiresAt) {
      return { reply: responder.expired(lang), tone: "warn", lang }; // pending cleared by reducer
    }
    if (parsed.intent === "cancel") return handleCancel(data, p, lang); // discard
    if (parsed.intent === "confirm") return handleConfirm(data, p, lang); // approve
    // Unclear answer ("hmm", noise, unknown) -> write nothing, keep card.
    return {
      reply: responder.confirmYesNo(lang),
      tone: "warn",
      lang,
      pending: p, // hold until expiry
    };
  }

  // ---- No pending write. A new command always cancels a pending one. ----
  switch (parsed.intent) {
    case "stock_read":
      return readStock(data, parsed, lang);
    case "stock_add":
      return startAdd(data, parsed, lang, state.offline);
    case "sale":
      return startSale(data, parsed, lang, state.offline);
    case "credit_add":
      return startCredit(data, parsed, lang, state.offline);
    case "payment":
      return startPayment(data, parsed, lang, state.offline);
    case "balance_read":
      return readBalance(data, parsed, lang);
    case "low_stock":
      return lowStock(data, lang);
    case "sales_summary":
      return summary(data, lang);
    case "clarify":
      // Misheard-number conflict ("Pandrah ya pachaas?"): write nothing.
      return {
        reply: responder.numberAmbiguity(lang, parsed.ambiguous?.options ?? []),
        tone: "warn",
        lang,
      };
    case "noise":
      return { reply: responder.noise(lang), tone: "warn", lang };
    case "unknown":
      return { reply: responder.noise(lang), tone: "warn", lang };
    default:
      return { reply: responder.confirmYesNo(lang), tone: "warn", lang };
  }
}

// ---- helpers -----------------------------------------------------------

function readStock(data: AppData, parsed: ParseResult, lang: Lang): Step {
  const pid = parsed.product?.id;
  if (!pid) return { reply: responder.confirmYesNo(lang), tone: "warn", lang };
  const r = tools.get_stock(data, pid);
  if (!r.ok) return { reply: responder.noise(lang), tone: "warn", lang };
  const { product, daysLeft: d } = r.data!;
  return {
    reply: responder.stockRead(lang, product.name, product.stock, product.unit, d),
    tone: "ok",
    lang,
    card: { kind: "stock", productId: pid },
  };
}

function startAdd(_data: AppData, parsed: ParseResult, lang: Lang, offline: boolean): Step {
  const p = parsed.product;
  const qty = parsed.qty;
  if (!p || !qty) return { reply: responder.noise(lang), tone: "warn", lang };
  const from = p.stock;
  const to = from + qty;
  // Item quantity > 100 (not rupees) requires "1-5-0, sahi?" first.
  if (qty > 100) {
    return { reply: responder.bigNumber(lang, qty), tone: "warn", lang, guardNumber: qty };
  }
  const pending = mkPending({
    intent: "stock_add",
    payload: { productId: p.id, qty },
    preview: `${p.name} ${from} → ${to}`,
    spoken: responder.confirmAdd(lang, p.name, qty, p.unit, from, to),
    offline,
  });
  return { reply: pending.spoken, tone: "confirm", lang, card: { kind: "pending", pending }, pending, guardNumber: qty };
}

function startSale(_data: AppData, parsed: ParseResult, lang: Lang, offline: boolean): Step {
  const p = parsed.product;
  const qty = parsed.qty;
  if (!p || !qty) return { reply: responder.noise(lang), tone: "warn", lang };
  if (qty > p.stock) {
    return { reply: responder.rejectSaleOverStock(lang, p.name, p.stock), tone: "error", lang, card: { kind: "stock", productId: p.id } };
  }
  const pending = mkPending({
    intent: "sale",
    payload: { productId: p.id, qty },
    preview: `${p.name} −${qty} (stock ${p.stock} → ${p.stock - qty})`,
    spoken: responder.confirmSale(lang, p.name, qty, p.unit),
    offline,
  });
  return { reply: pending.spoken, tone: "confirm", lang, card: { kind: "pending", pending }, pending, guardNumber: qty };
}

function startCredit(data: AppData, parsed: ParseResult, lang: Lang, offline: boolean): Step {
  const amount = parsed.amount;
  const cust = data.customers.find((c) => c.id === parsed.customerId);
  if (!amount || !cust) {
    // unknown customer -> ask before adding (never invent).
    const guessed = matchCustomer(parsed.raw, data.customers);
    const label = (guessed ? data.customers.find((c) => c.id === guessed)?.name : undefined) ?? parsed.raw.trim().split(/\s+/)[0] ?? "customer";
    return { reply: responder.unknownCustomer(lang, label), tone: "warn", lang };
  }
  const pending = mkPending({
    intent: "credit_add",
    payload: { customerId: cust.id, amount },
    preview: `${cust.name} +₹${amount}`,
    spoken: responder.confirmCredit(lang, cust.name, amount),
    offline,
  });
  return { reply: pending.spoken, tone: "confirm", lang, card: { kind: "pending", pending }, pending, guardNumber: amount };
}

function startPayment(data: AppData, parsed: ParseResult, lang: Lang, offline: boolean): Step {
  const amount = parsed.amount;
  const cust = data.customers.find((c) => c.id === parsed.customerId);
  if (!amount || !cust) return { reply: responder.noise(lang), tone: "warn", lang };
  if (amount > cust.balance) {
    return { reply: responder.rejectPaymentOverBalance(lang, cust.name, cust.balance), tone: "error", lang };
  }
  const pending = mkPending({
    intent: "payment",
    payload: { customerId: cust.id, amount },
    preview: `${cust.name} −₹${amount}`,
    spoken: responder.confirmPayment(lang, cust.name, amount),
    offline,
  });
  return { reply: pending.spoken, tone: "confirm", lang, card: { kind: "pending", pending }, pending, guardNumber: amount };
}

function readBalance(data: AppData, parsed: ParseResult, lang: Lang): Step {
  const cust = data.customers.find((c) => c.id === parsed.customerId);
  if (!cust) return { reply: responder.noise(lang), tone: "warn", lang };
  const r = tools.get_balance(data, cust.id);
  if (!r.ok) return { reply: responder.noise(lang), tone: "warn", lang };
  const d = r.data!;
  return {
    reply: responder.balanceRead(lang, cust.name, d.balance, d.daysUnpaid, d.flagged),
    tone: d.flagged ? "warn" : "ok",
    lang,
    card: { kind: "ledger", customerId: cust.id },
  };
}

function lowStock(data: AppData, lang: Lang): Step {
  const items = tools.list_low_stock(data);
  return {
    reply: responder.lowStock(lang, items),
    tone: items.length ? "warn" : "ok",
    lang,
    card: items.length ? { kind: "lowStock", items } : undefined,
  };
}

function summary(data: AppData, lang: Lang): Step {
  const s = tools.sales_summary(data);
  return {
    reply: responder.salesSummary(lang, s.count, s.totalQty, s.totalValue),
    tone: "ok",
    lang,
    card: { kind: "salesSummary", at: s.day },
  };
}

// ---- confirm / cancel ----------------------------------------------------

function handleConfirm(data: AppData, p: PendingWrite, lang: Lang): Step {
  const { intent, payload } = p;
  const pid = payload.productId as string | undefined;
  const cid = payload.customerId as string | undefined;
  const qty = payload.qty as number | undefined;
  const amount = payload.amount as number | undefined;
  const day = tools.today();
  const dayMs = Date.now();

  // Build the next data (pure copies) so the reducer can persist + read-back
  // verify it. No mutation of the incoming `data`.
  const next: AppData = JSON.parse(JSON.stringify(data));

  switch (intent) {
    case "stock_add": {
      const prod = next.products.find((x) => x.id === pid);
      const r = tools.adjust_stock(data, pid!, qty!);
      if (!r.ok || !prod) return { reply: rejectReason(lang, r.reason), tone: "error", lang };
      prod.stock = r.data!.to;
      return {
        reply: responder.doneAdd(lang, prod.name, r.data!.from, r.data!.to),
        tone: "ok", lang, nextData: next, applied: true,
        card: { kind: "stock", productId: pid! },
      };
    }
    case "sale": {
      const prod = next.products.find((x) => x.id === pid);
      const r = tools.record_sale(data, pid!, qty!);
      if (!r.ok || !prod)
        return { reply: responder.rejectSaleOverStock(lang, prod?.name ?? "", r.data?.remaining ?? 0), tone: "error", lang };
      prod.stock = r.data!.remaining;
      next.sales.push({ productId: pid!, qty: qty!, at: day, ts: dayMs });
      return {
        reply: responder.doneSale(lang, prod.name, qty!, r.data!.remaining, prod.unit),
        tone: "ok", lang, nextData: next, applied: true,
        card: { kind: "stock", productId: pid! },
      };
    }
    case "credit_add": {
      const cust = next.customers.find((c) => c.id === cid);
      const r = tools.add_credit(data, cid!, amount!);
      if (!r.ok || !cust) return { reply: rejectReason(lang, r.reason), tone: "error", lang };
      cust.balance = r.data!.newBalance;
      return {
        reply: responder.doneCredit(lang, cust.name, r.data!.newBalance),
        tone: "ok", lang, nextData: next, applied: true,
        card: { kind: "ledger", customerId: cid! },
      };
    }
    case "payment": {
      const cust = next.customers.find((c) => c.id === cid);
      const r = tools.record_payment(data, cid!, amount!);
      if (!r.ok || !cust)
        return { reply: responder.rejectPaymentOverBalance(lang, cust?.name ?? "", r.data?.remaining ?? 0), tone: "error", lang };
      cust.balance = r.data!.remaining;
      cust.daysUnpaid = 0;
      return {
        reply: responder.donePayment(lang, cust.name, r.data!.remaining),
        tone: "ok", lang, nextData: next, applied: true,
        card: { kind: "ledger", customerId: cid! },
      };
    }
    default:
      return { reply: responder.confirmYesNo(lang), tone: "warn", lang };
  }
}

function handleCancel(data: AppData, p: PendingWrite, lang: Lang): Step {
  const cid = p.payload.customerId as string | undefined;
  const pid = p.payload.productId as string | undefined;
  const cust = data.customers.find((c) => c.id === cid);
  if (cust) {
    return {
      reply:
        lang === "te"
          ? `సరే, రద్దు చేశాను, ${cust.name} బాకీ ${money(cust.balance)}.`
          : lang === "en"
            ? `Cancelled, ${cust.name} stays at ${money(cust.balance)}.`
            : `रद्द कर दिया, ${cust.name} ${money(cust.balance)} ही बकाया है।`,
      tone: "ok", lang, card: { kind: "ledger", customerId: cust.id },
    };
  }
  const prod = data.products.find((x) => x.id === pid);
  if (prod) {
    return { reply: responder.cancelAdd(lang, prod.name, prod.stock, prod.unit), tone: "ok", lang, card: { kind: "stock", productId: prod.id } };
  }
  return { reply: lang === "te" ? `సరే, రద్దు చేశాను.` : lang === "en" ? "Cancelled." : "Cancel kar diya.", tone: "ok", lang };
}

function rejectReason(lang: Lang, reason?: string): string {
  if (reason === "over_stock")
    return lang === "te"
      ? `కాదు, స్టాక్ సరిపోలడం లేదు.`
      : lang === "en"
        ? "No, stock is not enough."
        : "Nahi, stock itna nahi hai.";
  if (reason === "zero") return responder.rejectZero(lang);
  return responder.noise(lang);
}

function money(n: number) { return `₹${n.toLocaleString("en-IN")}`; }

// ---- pending factory -----------------------------------------------------

let pidSeq = 0;
function mkPending(
  o: { intent: PendingWrite["intent"]; payload: PendingWrite["payload"]; preview: string; spoken: string; offline?: boolean },
): PendingWrite {
  const now = Date.now();
  return {
    id: `w${now}_${pidSeq++}`,
    intent: o.intent,
    payload: o.payload,
    preview: o.preview,
    spoken: o.spoken,
    guardNumber: o.offline ? undefined : (o.payload.qty ?? o.payload.amount) as number | undefined,
    createdAt: now,
    expiresAt: o.offline ? 0 : now + PENDING_TTL, // offline => no expiry
    offline: o.offline,
  };
}
