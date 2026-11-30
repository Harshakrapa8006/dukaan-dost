// CardView — renders the active orchestrator Card (stock / ledger /
// lowStock / salesSummary / pending) from stored data. No mockups: everything
// is computed from AppData + the PendingWrite.

import { useEffect, useRef, useState } from "react";
import type { AppData, Card, PendingWrite } from "@/core/domain/types";
import { daysLeft, flagBalance, today } from "@/core/tools";
import { PlusIcon, MinusIcon, LedgerIcon } from "./icons";

const money = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const unitWord = (u: string) => (u === "pkt" ? "packets" : u);

export function CardView({
  card,
  data,
  onConfirm,
  onCancel,
}: {
  card: Card;
  data: AppData;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  switch (card.kind) {
    case "stock":
      return <StockCard data={data} id={card.productId} />;
    case "ledger":
      return <LedgerCard data={data} id={card.customerId} />;
    case "lowStock":
      return <LowStockCard items={card.items} />;
    case "pending":
      return <PendingCard pending={card.pending} onConfirm={onConfirm} onCancel={onCancel} />;
    case "salesSummary":
      return <SalesCard data={data} at={card.at} />;
    default:
      return null;
  }
}

function StockCard({ data, id }: { data: AppData; id: string }) {
  const p = data.products.find((x) => x.id === id);
  if (!p) return null;
  const d = daysLeft(p);
  const low = p.stock <= p.reorder;
  return (
    <div className="card rise">
      <div className="card-label">
        Stock {low && <span className="flag">Reorder</span>}
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
        <span className="stock-name">{p.name}</span>
        <span className="stock-unit">per {p.unit} · {money(p.price)}</span>
      </div>
      <div className="stock-days" style={{ marginTop: 12 }}>
        <span className={`n ${low ? "low" : ""}`}>{p.stock}</span>
        <span>
          <span className="l">{unitWord(p.unit)} in hand</span>
          <br />
          <span className="l" style={{ color: "var(--ink-3)", fontSize: 11.5 }}>
            ~{d === Infinity ? "—" : d} din chalenge
          </span>
        </span>
      </div>
      <div className="stock-grid">
        <div className="stat">
          <div className="k">Reorder point</div>
          <div className="v">
            {p.reorder} <small>{p.unit}</small>
          </div>
        </div>
        <div className="stat">
          <div className="k">Avg / din</div>
          <div className="v">
            {p.daily} <small>{p.unit}</small>
          </div>
        </div>
      </div>
      {low && (
        <div style={{ fontSize: 13, color: "var(--ink-2)" }}>
          Order <b>{2 * p.reorder - p.stock} {p.unit}</b> — bol ke add karein.
        </div>
      )}
    </div>
  );
}

function LedgerCard({ data, id }: { data: AppData; id: string }) {
  const c = data.customers.find((x) => x.id === id);
  if (!c) return null;
  const flagged = flagBalance(c.balance, c.daysUnpaid);
  return (
    <div className="card rise">
      <div className="card-label">
        Khata · {c.name} {flagged && <span className="flag">Flagged</span>}
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
        <span className="stock-name" style={{ color: c.balance > 0 ? "var(--indigo)" : "var(--ok)" }}>
          {money(c.balance)}
        </span>
        <span className="stock-unit">baki</span>
      </div>
      <div className="stock-grid">
        <div className="stat">
          <div className="k">Days unpaid</div>
          <div className="v">
            {c.daysUnpaid} <small>din</small>
          </div>
        </div>
        <div className="stat">
          <div className="k">Status</div>
          <div className="v" style={{ fontSize: 15, color: flagged ? "var(--warn)" : "var(--ok)" }}>
            {flagged ? "Attention" : "Clear"}
          </div>
        </div>
      </div>
    </div>
  );
}

function LowStockCard({ items }: { items: import("@/core/domain/types").LowItem[] }) {
  if (items.length === 0) return null;
  return (
    <div className="card rise">
      <div className="card-label">Reorder list · {items.length} item</div>
      {items.map((i) => (
        <div className="lorow" key={i.product.id}>
          <div>
            <div className="n">{i.product.name}</div>
            <div className="m">
              {i.product.stock} {i.product.unit} · reorder {i.product.reorder}
            </div>
          </div>
          <div className="o">Order {i.orderQty}</div>
        </div>
      ))}
    </div>
  );
}

function SalesCard({ data, at }: { data: AppData; at: string }) {
  const day = at === today() ? data.sales : [];
  const count = day.reduce((a, s) => a + s.qty, 0);
  const value = day.reduce((a, s) => a + (data.products.find((p) => p.id === s.productId)?.price ?? 0) * s.qty, 0);
  return (
    <div className="card rise">
      <div className="card-label">Aaj ki bikri</div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
        <span className="stock-name" style={{ color: "var(--ok)" }}>
          {money(value)}
        </span>
        <span className="stock-unit">{count} items</span>
      </div>
    </div>
  );
}

// Pending write card: preview + countdown ring + Confirm/Cancel.
function PendingCard({
  pending,
  onConfirm,
  onCancel,
}: {
  pending: PendingWrite;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    timerRef.current = setInterval(() => setNow(Date.now()), 500);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const isCredit = pending.intent === "credit_add" || pending.intent === "payment";
  const total = pending.offline ? 0 : pending.expiresAt - pending.createdAt;
  const left = pending.offline ? 0 : Math.max(0, pending.expiresAt - now);
  const frac = total > 0 ? left / total : 0;
  const C = 2 * Math.PI * 15;
  const mm = Math.floor((left / 1000) / 60);
  const ss = String(Math.ceil((left / 1000) % 60)).padStart(2, "0");

  return (
    <div className="card rise" data-kind={isCredit ? "credit" : "stock"}>
      {!pending.offline && (
        <div className={`timer ${left <= 0 ? "exp" : ""}`}>
          <svg viewBox="0 0 34 34">
            <circle className="bg" cx="17" cy="17" r="15" />
            <circle className="fg" cx="17" cy="17" r="15" style={{ strokeDasharray: C, strokeDashoffset: C * (1 - frac) }} />
          </svg>
          <span className="tt">
            {mm}:{ss}
          </span>
        </div>
      )}
      <div className="card-label">
        {isCredit ? "Udhaar" : "Stock write"}
        {pending.offline && <span className="flag">Offline — pending</span>}
      </div>
      <div className="pending-top">
        <div className="pending-ic">
          {isCredit ? <LedgerIcon /> : pending.intent === "sale" ? <MinusIcon /> : <PlusIcon />}
        </div>
        <div style={{ flex: 1 }}>
          <div className="pending-title">{pending.guardNumber != null ? `Confirm: ${pending.guardNumber}` : "Confirm"} · apply</div>
          <div className="pending-sub">{pending.preview}</div>
        </div>
      </div>
      <div className="pending-q">{pending.spoken}</div>
      <div className="pending-actions">
        <button className="btn btn-no" onClick={onCancel}>
          Nahi <span className="sub">Cancel</span>
        </button>
        <button className="btn btn-yes" onClick={onConfirm}>
          Haan <span className="sub">Confirm</span>
        </button>
      </div>
    </div>
  );
}
