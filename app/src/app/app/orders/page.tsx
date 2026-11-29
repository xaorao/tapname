"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AppShell, ScreenHeader } from "@/components/AppShell";
import { api } from "@/lib/account";
import { timeAgo } from "@/lib/format";

type Order = { receiptId: number; title: string; name: string; address: string; country: string; contact: string; shipped: boolean; tracking: string; createdAt: number };

function Orders() {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [tracking, setTracking] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api<{ orders: Order[] }>("/api/orders").then((r) => setOrders(r.orders)).catch((e: Error) => setError(e.message)), []);
  useEffect(() => {
    void load();
  }, [load]);

  async function ship(o: Order) {
    setError(null);
    try {
      await api("/api/orders", { method: "PATCH", body: JSON.stringify({ receiptId: o.receiptId, tracking: tracking[o.receiptId] ?? "" }) });
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
      <ScreenHeader back="/app/money" jp="ちゅうもん" title="Parcels to send" />
      <p className="small muted">Addresses are shown only to you and to the buyer. Send what was bought, then mark it sent.</p>
      {error && <p className="notice bad" role="alert">{error}</p>}
      <div className="stack grow" aria-busy={orders === null}>
        {orders?.length === 0 && <p className="notice center">No parcels to send. Orders appear here when someone buys something you post and gives an address.</p>}
        {orders?.map((o) => (
          <article key={o.receiptId} className="card stack" style={{ borderRadius: 20, gap: 8, boxShadow: "0 4px 0 var(--ink)" }} data-testid="order">
            <div className="row between">
              <span className="strong" style={{ fontSize: 14.5, overflowWrap: "anywhere" }}>{o.title}</span>
              <span className={`pill ${o.shipped ? "bg-mint" : "bg-butter"}`}>{o.shipped ? "sent" : "to send"}</span>
            </div>
            <p style={{ fontSize: 14, fontWeight: 700, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{o.name}{"\n"}{o.address}{"\n"}{o.country}</p>
            {o.contact && <p className="small">Contact: {o.contact}</p>}
            <div className="row wrap small muted" style={{ gap: 10 }}>
              <span>{timeAgo(o.createdAt)}</span>
              <Link href={`/r/${o.receiptId}`}>Receipt No. {o.receiptId}</Link>
            </div>
            {o.shipped ? (
              o.tracking && <p className="small">Tracking: {o.tracking}</p>
            ) : (
              <div className="row">
                <input className="input" aria-label="Tracking number (optional)" placeholder="Tracking number (optional)" value={tracking[o.receiptId] ?? ""} maxLength={120} onChange={(e) => setTracking((t) => ({ ...t, [o.receiptId]: e.target.value }))} />
                <button type="button" className="btn small primary" onClick={() => ship(o)}>Mark sent</button>
              </div>
            )}
          </article>
        ))}
      </div>
    </>
  );
}

export default function OrdersPage() {
  return <AppShell tabs={false} needsPage>{() => <Orders />}</AppShell>;
}
