// Seed data. 15 products, 5 customers, and a previous-30-day sales history
// per product. Today (index -1) starts empty; the last 30 buckets hold the
// seeded daily values so the 14-day average equals the `daily` column.

import type { AppData, Product, Customer, SalesHistory } from "../core/domain/types";

const P = (
  id: string, name: string, aliases: string[], unit: string,
  stock: number, reorder: number, price: number, daily: number,
): Product => ({ id, name, aliases, unit, stock, reorder, price, daily });

export const PRODUCTS: Product[] = [
  P("maggi", "Maggi", ["chhota Maggi", "chota maggi", "maggi 150"], "pkt", 24, 30, 14, 8),
  P("parleg", "Parle-G", ["Parleji", "parle g", "parleg"], "pkt", 12, 20, 10, 6),
  P("atta", "Atta", ["aata", "ata"], "kg", 40, 15, 45, 5),
  P("rice", "Rice", ["chawal", "biyyam", "cheeni rai"], "kg", 80, 25, 60, 7),
  P("sugar", "Sugar", ["cheeni", "shaakar"], "kg", 30, 10, 45, 4),
  P("salt", "Salt", ["namak", "uppu", "nannak"], "pkt", 25, 10, 28, 2),
  P("toor", "Toor Dal", ["kandi pappu", "toor", "toor dal"], "kg", 18, 8, 160, 2),
  P("oil", "Oil", ["tel", "nune", "nenu"], "L", 20, 10, 140, 3),
  P("tea", "Tea", ["chai patti", "chai", "cha"], "pkt", 15, 6, 120, 1),
  P("milk", "Milk", ["doodh", "paalu", "dugh"], "pkt", 10, 12, 30, 9),
  P("bread", "Bread", ["bhed", "bread"], "pkt", 8, 6, 40, 4),
  P("soap", "Soap", ["sabun", "sabun"], "pc", 35, 12, 35, 3),
  P("surf", "Surf Excel", ["surf", "surf excel", "surfin"], "pkt", 14, 8, 70, 2),
  P("goodday", "Good Day", ["biscuit", "good day", "goodday"], "pkt", 28, 10, 30, 3),
  P("colgate", "Colgate", ["toothpaste", "colgiet", "colgate"], "pc", 9, 5, 55, 1),
];

export const CUSTOMERS: Customer[] = [
  { id: "ramesh", name: "Ramesh", balance: 1200, daysUnpaid: 5 },
  { id: "sita", name: "Sita", balance: 2450, daysUnpaid: 8 },
  { id: "imran", name: "Imran", balance: 600, daysUnpaid: 45 },
  { id: "lakshmi", name: "Lakshmi", balance: 0, daysUnpaid: 2 },
  { id: "venkat", name: "Venkat", balance: 350, daysUnpaid: 10 },
];

// 30 days of history per product; each day = the seeded `daily` value so the
// last-14-day average matches exactly. Today is not part of this.
const DAYS = 30;

export function seedHistory(): SalesHistory {
  const h: SalesHistory = {};
  for (const p of PRODUCTS) h[p.id] = Array(DAYS).fill(p.daily);
  return h;
}

export function seedData(): AppData {
  return {
    products: PRODUCTS.map((p) => ({ ...p, aliases: [...p.aliases] })),
    customers: CUSTOMERS.map((c) => ({ ...c })),
    sales: [], // zero today
    credits: [],
    payments: [],
    history: seedHistory(),
  };
}
