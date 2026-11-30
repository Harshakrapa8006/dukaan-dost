// NLUParser — deterministic, local, no LLM.
// Turns a transcript (Devanagari / Telugu / Roman / latin digits) into a
// ParseResult the Orchestrator can act on. All matching is alias + glossary
// based so it works across a language toggle, offline, and with code-mixing.

import type { Intent, Lang, ParseResult, Product } from "../domain/types";
import { glossary, matchCustomer, matchProduct } from "./normalize";
import { parseNumber, numberConflict } from "./numbers";

export interface ParserContext {
  products: Product[];
  customers: { id: string; name: string }[];
  language: Lang;
  // memory: last product / customer / intent so "Aur Parle-G ka?" reuses intent
  lastProduct?: Product;
  lastIntent?: Intent;
}

const detect = (text: string, preferred: Lang): Lang => {
  const hasTelugu = /[ఀ-ి]/.test(text);
  const hasDevanagari = /[ऀ-ि]/.test(text);
  if (hasTelugu) return "te";
  if (hasDevanagari) return "hi";
  return preferred === "en" ? "en" : "hi";
};

const CONFIRM = /^(haan|haa|haa|yes|yeah|haa?n|avunu|chey|ok|okay|confirm)\b/i;
const CANCEL = /^(nahi|na|no|nhi|nope|vaddu|cancel|nhi)\b/i;
const CLARIFY_ASK = /(pandrah|pachaas|sahi\??|kitne|kitya|ennai)/i;

export function parse(text: string, ctx: ParserContext): ParseResult {
  const language = detect(text, ctx.language);
  const tags = glossary(text);
  const num = parseNumber(text);
  const prod = matchProduct(text, ctx.products);
  const cust = matchCustomer(text, ctx.customers);

  const base: ParseResult = {
    intent: "unknown",
    language,
    raw: text.trim(),
    confidence: "medium",
    product: prod?.product,
    customerId: cust ?? undefined,
    qty: num?.value,
    guardNumber: num?.value,
  };

  // Standalone confirm / cancel.
  const trimmed = text.trim();
  if (CONFIRM.test(trimmed)) {
    return { ...base, intent: "confirm", confidence: "high" };
  }
  if (CANCEL.test(trimmed)) {
    return { ...base, intent: "cancel", confidence: "high" };
  }

  // Misheard-number guard: two distinct quantities in one line -> clarify,
  // write nothing ("Pandrah ya pachaas?"). Checked before any write intent.
  const conflict = numberConflict(text);
  if (conflict) {
    return {
      ...base,
      intent: "clarify",
      confidence: "low",
      ambiguous: {
        kind: "number",
        options: conflict.map(String),
        hint: conflict.map((n) => `${n}`).join(" ya "),
      },
    };
  }

  // "Ramesh ka udhaar?" / "balance" — credit balance read.
  if (tags.includes("balance") || (cust && /kati|kitna|kitne|balance|baki/i.test(text))) {
    return { ...base, intent: "balance_read", confidence: "high" };
  }

  // Credit add: "Ramesh ka 200 udhaar likh do" / "rayandi".
  if (tags.includes("credit-add") || (tags.includes("credit") && num && cust)) {
    return { ...base, intent: "credit_add", amount: num?.value, confidence: "high" };
  }

  // Payment: "Ramesh ne 100 diye" / "dida".
  if (tags.includes("payment") && cust && num) {
    return { ...base, intent: "payment", amount: num.value, confidence: "high" };
  }

  // Sale: "2 Parle-G bech diye" / "ammanu".
  if (tags.includes("sale") && prod && num) {
    return { ...base, intent: "sale", qty: num.value, confidence: "high" };
  }

  // Stock add: "Maggi ke 10 packets add kar do" / "cheyyi".
  if (tags.includes("stock-add") && prod && num) {
    return { ...base, intent: "stock_add", qty: num.value, confidence: "high" };
  }

  // Low stock: "kya khatam ho raha hai".
  if (/khatam|reorder|low stock|replenish|kam pad/i.test(text)) {
    return { ...base, intent: "low_stock", confidence: "high" };
  }

  // Sales summary: "aaj ki bikri".
  if (/bikri|sale.*aaj|aaj.*sale|today/i.test(text)) {
    return { ...base, intent: "sales_summary", confidence: "high" };
  }

  // Stock read: "Maggi ke kitne packets bache hain?" / "Maggi enni unnayi?"
  if ((prod || ctx.lastProduct) && /(kitne|kitna|bache|baki|kitya|ennai|left|how much)/i.test(text)) {
    // "Aur Parle-G ka?" -> reuses last intent when the number keyword is absent.
    const followUp = !prod && ctx.lastProduct && ctx.lastIntent === "stock_read";
    return {
      ...base,
      intent: "stock_read",
      product: prod?.product ?? ctx.lastProduct,
      confidence: followUp ? "high" : "medium",
    };
  }

  // Follow-up read with no new number/keyword: "Aur Parle-G ka?"
  if (prod && ctx.lastIntent === "stock_read") {
    return { ...base, intent: "stock_read", confidence: "high" };
  }

  // Clarify: misheard-number conflict.
  if (CLARIFY_ASK.test(text) || num === null && prod && /(sahi|kitne)/i.test(text)) {
    return { ...base, intent: "clarify", confidence: "low" };
  }

  // Noise / silence: very short, no known tokens.
  if (trimmed.length < 3 || /^\s*$/.test(trimmed)) {
    return { ...base, intent: "noise", confidence: "low" };
  }

  return { ...base, intent: "unknown", confidence: "low" };
}
