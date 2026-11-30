// Local normalization: Devanagari/Telugu -> Roman transliteration,
// alias + cross-language glossary matching. No LLM, no network.

import type { Product } from "../domain/types";

// Minimal Devanagari -> roman (covers shop + common words).
const DEVANAGARI: [RegExp, string][] = [
  [/ा/g, "a"], [/ि/g, "i"], [/ु/g, "u"], [/े/g, "e"], [/ो/g, "o"],
  [/ै/g, "ai"], [/ौ/g, "au"], [/ं/g, "m"], [/ऱ/g, "rr"],
  [/अ/g, "a"], [/आ/g, "aa"], [/इ/g, "i"], [/ई/g, "ee"],
  [/उ/g, "u"], [/ऊ/g, "oo"], [/ऋ/g, "ri"], [/ऌ/g, "ru"],
  [/ऍ/g, "li"], [/ऎ/g, "aa"], [/ग/g, "g"], [/क/g, "k"],
  [/ख/g, "kh"], [/च/g, "ch"], [/ट/g, "t"], [/ठ/g, "th"],
  [/ड/g, "d"], [/त/g, "t"], [/थ/g, "th"], [/द/g, "d"],
  [/न/g, "n"], [/प/g, "p"], [/म/g, "m"], [/र/g, "r"],
  [/ल/g, "l"], [/व/g, "v"], [/श/g, "sh"], [/स/g, "s"],
];

// Telugu -> roman (common letters).
const TELUGU: [RegExp, string][] = [
  [/అ/g, "a"], [/ఆ/g, "aa"], [/ఇ/g, "i"], [/ఈ/g, "ee"],
  [/ఉ/g, "u"], [/ఊ/g, "oo"], [/ఎ/g, "aa"], [/ఏ/g, "ee"],
  [/ఐ/g, "oo"], [/఑/g, "au"], [/క/g, "k"], [/ఖ/g, "kh"],
  [/జ/g, "ch"], [/ట/g, "t"], [/ఠ/g, "th"], [/డ/g, "d"],
  [/త/g, "t"], [/థ/g, "th"], [/ద/g, "d"], [/న/g, "n"],
  [/ప/g, "p"], [/మ/g, "m"], [/ర/g, "r"], [/ల/g, "l"],
  [/వ/g, "v"], [/శ/g, "sh"], [/స/g, "s"],
];

export function romanize(input: string): string {
  let s = input;
  for (const [re, rep] of [...DEVANAGARI, ...TELUGU]) s = s.replace(re, rep);
  return s;
}

// Cross-language + colloquial glossary. Keyed on romanized, lowercase text;
// longest keys matched first so "kandi pappu" wins over "kandi".
const GLOSSARY: [RegExp, string][] = [
  // credit / udhaar (adding a customer's outstanding). \b keeps "khatam" (low
  // stock) from matching.
  [/\bkhat[aeo]\b/i, "credit"], [/\buda?har\b|udhaar|udhaa/i, "credit"],
  [/\bbaki\b|baaki|bakiya/i, "balance"],
  [/rayandi|rakandi|\brayi\b|rakhi/i, "credit-add"],
  // add stock / restock
  [/\badd\b|\bjod\b/i, "stock-add"],
  [/cheyyi|chey\b/i, "do"],
  // sale
  [/bech|bich|vikra|ammanu|ammani/i, "sale"],
  // payment (customer paying back)
  [/\bdiye\b|\bdijai\b|dida\b|dadi\b/i, "payment"],
];

export function glossary(text: string): string[] {
  const out: string[] = [];
  for (const [re, tag] of GLOSSARY) if (re.test(text)) out.push(tag);
  return out;
}

// ---- product matching ---------------------------------------------------

function normalizeWord(w: string): string {
  return romanize(w.toLowerCase()).replace(/[^a-z0-9‑-]/g, "");
}

/**
 * Match a product by name or alias. Tolerant: exact/substring on the
 * romanized text. Returns { product, fuzzy } where fuzzy=true means the hit
 * was a near-miss that must be confirmed ("Parle-G, sahi?").
 */
export function matchProduct(
  text: string,
  products: Product[],
): { product: Product; fuzzy: boolean } | null {
  const roman = romanize(text.toLowerCase());
  let best: { product: Product; score: number } | null = null;

  for (const p of products) {
    const cands = [p.name, ...p.aliases];
    for (const c of cands) {
      const rc = normalizeWord(c);
      if (!rc) continue;
      // exact word containment
      if (roman.includes(rc)) {
        const score = c === p.name ? 100 : 70;
        if (!best || score > best.score) best = { product: p, score };
        continue;
      }
      // fuzzy: drop the candidate, compare with Levenshtein <= 2 on any 3+ token
      for (const tok of roman.split(/\s+/)) {
        if (tok.length >= 3 && rc.length >= 3 && levenshtein(tok, rc) <= 2 && Math.abs(tok.length - rc.length) <= 2) {
          const score = 40;
          if (!best || score > best.score) best = { product: p, score };
        }
      }
    }
  }
  if (!best) return null;
  return { product: best.product, fuzzy: best.score < 60 };
}

function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
  return dp[m][n];
}

// Customer matching is intentionally strict — never invent a customer.
export function matchCustomer(text: string, customers: { id: string; name: string }[]): string | null {
  const roman = romanize(text.toLowerCase());
  for (const c of customers) {
    const rc = normalizeWord(c.name);
    if (rc && roman.includes(rc)) return c.id;
  }
  return null;
}
