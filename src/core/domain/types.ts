// Dukaan Dost — domain types. Pure, no UI, no side effects.
// These mirror what a real backend REST resource would look like, so the
// whole layer can later be lifted behind an HTTP client without rewriting logic.

export type Lang = "hi" | "te" | "en";

export interface Product {
  id: string;
  name: string;
  aliases: string[]; // phonetic / brand nicknames, e.g. "Parleji" -> Parle-G
  unit: string; // pkt, kg, L, pc
  stock: number;
  reorder: number; // reorder point
  price: number; // ₹ per unit
  daily: number; // 14-day daily average (used for "days left")
}

export interface Customer {
  id: string;
  name: string;
  balance: number; // outstanding udhaar (₹)
  daysUnpaid: number;
}

export interface Sale {
  productId: string;
  qty: number;
  at: string; // ISO date (yyyy-mm-dd) for the day bucket
  ts: number; // epoch ms
}

export interface CreditEntry {
  customerId: string;
  amount: number;
  at: string; // yyyy-mm-dd
  ts: number;
}

export interface PaymentEntry {
  customerId: string;
  amount: number;
  at: string;
  ts: number;
}

export interface SalesHistory {
  [productId: string]: number[]; // last N days, oldest -> newest; index N-1 = yesterday
}

// ---- NLU result --------------------------------------------------------

export type Intent =
  | "stock_read"
  | "stock_add"
  | "sale"
  | "credit_add"
  | "payment"
  | "balance_read"
  | "low_stock"
  | "sales_summary"
  | "confirm"
  | "cancel"
  | "clarify"
  | "noise"
  | "unknown";

export interface ParseResult {
  intent: Intent;
  language: Lang;
  product?: Product;
  customerId?: string;
  customerName?: string;
  qty?: number;
  amount?: number; // ₹
  raw: string;
  confidence: "high" | "medium" | "low";
  /** A single value the confirmation must repeat back to guard against misheard numbers. */
  guardNumber?: number;
  /** Ambiguous candidate that requires clarification before confirming. */
  ambiguous?: { kind: "number" | "product"; options: string[]; hint: string };
}

export interface PendingWrite {
  id: string;
  intent: Intent;
  payload: Record<string, unknown>;
  preview: string; // human line shown on the card, with the number spelled out
  spoken: string; // the confirmation question
  guardNumber?: number;
  createdAt: number;
  expiresAt: number; // 2 min default
  offline?: boolean; // queued while offline; no expiry until reconfirmed online
}

export interface Transcript {
  text: string;
  language: Lang;
  ts: number;
  via: "voice" | "text" | "typed" | "wispr" | "whisper";
}

export interface Reply {
  text: string; // short, shown + spoken
  tone: "ok" | "confirm" | "warn" | "error" | "info";
  lang: Lang;
  guardNumber?: number;
  /** Attach a card to render (stock/ledger/low-list/etc.). */
  card?: Card;
}

export type Card =
  | { kind: "stock"; productId: string }
  | { kind: "pending"; pending: PendingWrite }
  | { kind: "ledger"; customerId: string }
  | { kind: "lowStock"; items: LowItem[] }
  | { kind: "salesSummary"; at: string };

export interface LowItem {
  product: Product;
  orderQty: number; // 2*reorder - stock
}

export interface AppData {
  products: Product[];
  customers: Customer[];
  sales: Sale[];
  credits: CreditEntry[];
  payments: PaymentEntry[];
  history: SalesHistory; // previous 30 days per product
}
