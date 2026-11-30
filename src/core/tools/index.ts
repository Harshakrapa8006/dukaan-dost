// ToolLayer — pure business functions, the app's "API". Each tool takes data
// and returns data (or a structured result). No persistence here: the
// orchestrator decides when to write through the repository.

import type { AppData, LowItem, Product, Sale } from "../domain/types";

export interface ToolResult<T> {
  ok: boolean;
  data?: T;
  reason?: string; // why a write was rejected (shown in the reply, in-language)
}

/** Days of inventory remaining = floor(stock / 14-day daily average). */
export function daysLeft(p: Product): number {
  if (p.daily <= 0) return Infinity;
  return Math.floor(p.stock / p.daily);
}

export function get_stock(data: AppData, productId: string): ToolResult<{ product: Product; daysLeft: number }> {
  const p = data.products.find((x) => x.id === productId);
  if (!p) return { ok: false, reason: "not_found" };
  return { ok: true, data: { product: p, daysLeft: daysLeft(p) } };
}

/**
 * adjust_stock: delta can be positive (restock "add kar do") or negative
 * (a sale). Guards: never below 0; a sale over stock is rejected.
 */
export function adjust_stock(
  data: AppData,
  productId: string,
  delta: number,
): ToolResult<{ from: number; to: number }> {
  if (delta === 0) return { ok: false, reason: "zero" };
  const p = data.products.find((x) => x.id === productId);
  if (!p) return { ok: false, reason: "not_found" };
  const to = p.stock + delta;
  if (to < 0) return { ok: false, reason: "over_stock", data: { from: p.stock, to: p.stock } };
  if (to > 1000000) return { ok: false, reason: "too_large" };
  return { ok: true, data: { from: p.stock, to } };
}

export function record_sale(
  data: AppData,
  productId: string,
  qty: number,
  day = today(),
): ToolResult<{ remaining: number; sale?: Sale }> {
  if (qty <= 0) return { ok: false, reason: "zero" };
  const p = data.products.find((x) => x.id === productId);
  if (!p) return { ok: false, reason: "not_found" };
  if (qty > p.stock) return { ok: false, reason: "over_stock", data: { remaining: p.stock } };
  const sale: Sale = { productId, qty, at: day, ts: Date.now() };
  return { ok: true, data: { remaining: p.stock - qty, sale } };
}

export function add_credit(
  data: AppData,
  customerId: string,
  amount: number,
): ToolResult<{ newBalance: number; flagged: boolean }> {
  if (amount <= 0) return { ok: false, reason: "zero" };
  const c = data.customers.find((x) => x.id === customerId);
  if (!c) return { ok: false, reason: "not_found" };
  const newBalance = c.balance + amount;
  return { ok: true, data: { newBalance, flagged: flagBalance(newBalance, c.daysUnpaid) } };
}

export function record_payment(
  data: AppData,
  customerId: string,
  amount: number,
): ToolResult<{ remaining: number }> {
  if (amount <= 0) return { ok: false, reason: "zero" };
  const c = data.customers.find((x) => x.id === customerId);
  if (!c) return { ok: false, reason: "not_found" };
  if (amount > c.balance) return { ok: false, reason: "over_balance", data: { remaining: c.balance } };
  return { ok: true, data: { remaining: c.balance - amount } };
}

export function get_balance(data: AppData, customerId: string): ToolResult<{ balance: number; daysUnpaid: number; flagged: boolean }> {
  const c = data.customers.find((x) => x.id === customerId);
  if (!c) return { ok: false, reason: "not_found" };
  return { ok: true, data: { balance: c.balance, daysUnpaid: c.daysUnpaid, flagged: flagBalance(c.balance, c.daysUnpaid) } };
}

/** Flag: balance > ₹2000, OR a positive balance unpaid 30+ days. */
export function flagBalance(balance: number, daysUnpaid: number): boolean {
  return balance > 2000 || (balance > 0 && daysUnpaid >= 30);
}

/** Items at/below reorder; order qty = 2*reorder - stock. */
export function list_low_stock(data: AppData): LowItem[] {
  const out: LowItem[] = [];
  for (const p of data.products) {
    if (p.stock <= p.reorder) out.push({ product: p, orderQty: 2 * p.reorder - p.stock });
  }
  return out;
}

export function sales_summary(data: AppData, day = today()) {
  const todaySales = data.sales.filter((s) => s.at === day);
  const totalQty = todaySales.reduce((a, s) => a + s.qty, 0);
  const totalValue = todaySales.reduce((a, s) => {
    const p = data.products.find((x) => x.id === s.productId);
    return a + (p ? p.price * s.qty : 0);
  }, 0);
  const byProduct = todaySales
    .map((s) => ({ product: data.products.find((x) => x.id === s.productId)!, qty: s.qty }))
    .filter((x) => x.product);
  return { day, count: todaySales.length, totalQty, totalValue, byProduct };
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}
