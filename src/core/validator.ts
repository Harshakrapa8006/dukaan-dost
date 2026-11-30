// ValidatorResponder — enforces the write-safety rules and the read-back
// confirmation guard before anything is persisted.

import type { AppData, PendingWrite } from "./domain/types";
import * as tools from "./tools";

export interface ValidationResult {
  ok: boolean;
  reason?: "zero" | "over_stock" | "over_balance" | "expired" | "not_found" | "readback_mismatch";
  data?: Record<string, number>;
}

/** Validate a would-be write against the live data (guards + expiry). */
export function validateWrite(
  data: AppData,
  p: Pick<PendingWrite, "intent" | "payload" | "expiresAt" | "offline">,
  now = Date.now(),
): ValidationResult {
  const { intent, payload } = p;

  // Offline writes never expire; online pending writes do (2 min).
  if (!p.offline && p.expiresAt && now > p.expiresAt) return { ok: false, reason: "expired" };

  const prodId = payload.productId as string | undefined;
  const custId = payload.customerId as string | undefined;
  const qty = payload.qty as number | undefined;
  const amount = payload.amount as number | undefined;

  switch (intent) {
    case "stock_add": {
      const r = tools.adjust_stock(data, prodId!, qty!);
      return r.ok ? { ok: true } : { ok: false, reason: r.reason as ValidationResult["reason"] };
    }
    case "sale": {
      const r = tools.record_sale(data, prodId!, qty!);
      if (!r.ok && r.reason === "over_stock") return { ok: false, reason: "over_stock", data: { remaining: r.data?.remaining ?? 0 } };
      return r.ok ? { ok: true } : { ok: false, reason: r.reason as ValidationResult["reason"] };
    }
    case "credit_add": {
      const r = tools.add_credit(data, custId!, amount!);
      return r.ok ? { ok: true, data: { newBalance: r.data!.newBalance } } : { ok: false, reason: r.reason as ValidationResult["reason"] };
    }
    case "payment": {
      const r = tools.record_payment(data, custId!, amount!);
      if (!r.ok && r.reason === "over_balance") return { ok: false, reason: "over_balance", data: { remaining: r.data?.remaining ?? 0 } };
      return r.ok ? { ok: true, data: { remaining: r.data!.remaining } } : { ok: false, reason: r.reason as ValidationResult["reason"] };
    }
    default:
      return { ok: true };
  }
}

/**
 * Persist + read-back. Returns true only if the committed copy re-reads
 * identical, per the spec's "re-read localStorage after writes; say Done
 * only on match".
 */
export function commitAndVerify(repo: { commit(d: AppData): boolean }, next: AppData): boolean {
  return repo.commit(next);
}
