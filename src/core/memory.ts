// Conversation memory: last N turns + last product/customer/intent,
// so a follow-up like "Aur Parle-G ka?" reuses the prior intent.

import type { Intent, ParseResult, Product, Transcript } from "./domain/types";

export interface Memory {
  turns: Transcript[];
  lastProduct?: Product;
  lastIntent?: Intent;
  lastCustomerId?: string;
}

const CAP = 10;

export function createMemory(): Memory {
  return { turns: [] };
}

export function recordTurn(m: Memory, t: Transcript, p?: ParseResult): Memory {
  const turns = [...m.turns, t].slice(-CAP);
  return {
    ...m,
    turns,
    lastProduct: p?.product ?? m.lastProduct,
    lastIntent: p?.intent !== "unknown" && p ? p.intent : m.lastIntent,
    lastCustomerId: p?.customerId ?? m.lastCustomerId,
  };
}
