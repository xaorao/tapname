"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { Address } from "viem";
import { api, useAccount } from "@/lib/account";
import { formatUsd } from "@/lib/price";
import { CopyButton } from "./CopyButton";
import { Icon } from "./Icon";
import { GiftBox } from "./GiftBox";
import { Reviews } from "./Reviews";

type Reply = {
  access: { allowed: boolean; why: "owner" | "bought" | "gift" | "not-signed-in" | "not-bought" | "underpaid"; receiptId?: number };
  ready: boolean;
  kind?: "file" | "link" | "text" | "keys" | "parcel";
  stock?: number | null;
  secret?: string | null;
  file?: { id: string; name: string; size: number } | null;
};

/** The bottom of a product page: the buy button, or the thing itself once the chain shows this account paid. */
export function ProductAccess({ owner, slug, blockId, price, flexible, ready, closed, via, affiliatePercent }: { owner: Address; slug: string; blockId: string; price: number; flexible: boolean; ready: boolean; closed: string | null; via?: string; affiliatePercent: number }) {
  const { account, signIn } = useAccount();
  const [reply, setReply] = useState<Reply | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<Reply>(`/api/products?owner=${owner}&block=${blockId}`).then(setReply).catch((e: Error) => setError(e.message));
  }, [owner, blockId]);
  useEffect(() => {
    if (account !== undefined) load();
  }, [account, load]);

  const a = reply?.access;

  // Until the answer arrives, offer nothing to buy: a buyer must never be shown "Buy" for something already theirs.
  if (reply === null && !error) {
    return (
      <section className="card stack push" style={{ borderRadius: 24, gap: 8, alignItems: "center" }} aria-busy="true" data-testid="access-checking">
        <span className="spinner" aria-hidden="true" />
        <p className="small muted center">Checking whether this is already yours…</p>
      </section>
    );
  }

  if (a?.allowed && reply) {
    return (
      <>
      <Reviews owner={owner} blockId={blockId} canReview={a.why === "bought"} isOwner={a.why === "owner"} />
      <section className="card bg-mint stack push" style={{ borderRadius: 24, gap: 10 }} aria-label="Yours" data-testid="unlocked">
        <div className="row">
          <span className="icon-tile bg-cream"><Icon name="check" stroke={3.200} /></span>
          <span className="display" style={{ fontSize: 16 }}>{a.why === "owner" ? "This is your product" : a.why === "gift" ? "This was given to you. It is yours." : "You bought this. It is yours."}</span>
        </div>
        {reply.kind === "file" && reply.file && (
          <a href={`/api/files/${reply.file.id}?owner=${owner}&block=${blockId}`} className="btn primary block" download>
            <Icon name="down" /> Download {reply.file.name}
          </a>
        )}
        {reply.kind === "link" && reply.secret && (
          <a href={reply.secret} target="_blank" rel="noopener noreferrer" className="btn primary block"><Icon name="out" /> Open your link</a>
        )}
        {reply.kind === "text" && reply.secret && (
          <div className="stack" style={{ gap: 8 }}>
            <p className="card flat" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontWeight: 700 }} data-testid="secret">{reply.secret}</p>
            <CopyButton text={reply.secret} />
          </div>
        )}
        {reply.kind === "keys" && (a.why === "bought" || a.why === "gift") && (
          reply.secret ? (
            <div className="stack" style={{ gap: 8 }}>
              <p className="small">Your licence key. It is yours alone and will always be shown here.</p>
              <p className="card flat mono" style={{ overflowWrap: "anywhere", fontSize: 14 }} data-testid="secret">{reply.secret}</p>
              <CopyButton text={reply.secret} />
            </div>
          ) : (
            <p className="notice warn">You paid, but the seller has run out of keys. Your receipt proves the purchase: ask the seller for your key.</p>
          )
        )}
        {reply.kind === "keys" && a.why === "owner" && <p className="small">{reply.stock ?? 0} unused keys in stock.</p>}
        {reply.kind === "parcel" && a.why === "bought" && <Delivery owner={owner} blockId={blockId} />}
        {reply.kind === "parcel" && a.why === "owner" && <Link href="/app/orders" className="btn block">See parcels to send</Link>}
        {!reply.ready && <p className="small">Nothing is attached to this product yet.</p>}
        {a.receiptId && <Link href={`/r/${a.receiptId}`} className="small strong">See your receipt</Link>}
        {a.why === "bought" && a.receiptId && reply.kind !== "parcel" && <GiftBox receiptId={a.receiptId} />}
      </section>
      </>
    );
  }

  return (
    <>
    <Reviews owner={owner} blockId={blockId} canReview={false} isOwner={false} />
    <div className="stack push" style={{ gap: 8 }}>
      {error && <p role="alert" className="notice bad">{error}</p>}
      {a?.why === "underpaid" && (
        <p className="notice warn" role="status">A payment for this was found, but it was for less than the price, so it does not unlock it.</p>
      )}
      {closed ? (
        <p className="notice warn">{closed} People who already bought it can still open it.</p>
      ) : reply && reply.stock === 0 ? (
        <p className="notice warn">Sold out: the seller has no keys left. Buying is closed until more are added.</p>
      ) : ready ? (
        <Link href={`/${slug}/pay?block=${blockId}${via ? `&via=${encodeURIComponent(via)}` : ""}`} className="btn primary big block">{flexible ? "Buy from" : "Buy for"} {formatUsd(price).replace(".00", "")}</Link>
      ) : (
        <p className="notice warn">This is not ready to buy yet. The seller has not attached anything to it.</p>
      )}
      {account === null && (
        <button type="button" className="btn ghost" onClick={() => signIn().then(load).catch((e: Error) => setError(e.message))}>I already bought this: sign in</button>
      )}
      <p className="small muted center">Your receipt is your key. It opens the moment you pay.</p>
      {affiliatePercent > 0 && account?.page && account.wallet.toLowerCase() !== owner.toLowerCase() && (
        <div className="card flat bg-butter stack" style={{ borderRadius: 18, gap: 6, padding: "10px 12px" }} data-testid="affiliate">
          <span className="small strong">Earn {affiliatePercent}% of each sale you send here. It is paid to you inside the buyer&apos;s payment.</span>
          <CopyButton text={`${typeof window === "undefined" ? "" : window.location.origin}/${slug}/p/${blockId}?via=${account.page.handle}`} label="Copy my link" />
        </div>
      )}
    </div>
    </>
  );
}

type Order = { name: string; address: string; country: string; contact: string; shipped: boolean; tracking: string };

/** Where to send what was bought. Shown only to the buyer; saved for the seller alone. */
function Delivery({ owner, blockId }: { owner: Address; blockId: string }) {
  const [order, setOrder] = useState<Order | null | undefined>(undefined);
  const [form, setForm] = useState({ name: "", address: "", country: "", contact: "" });
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ order: Order | null }>(`/api/orders?owner=${owner}&block=${blockId}`).then((r) => {
      setOrder(r.order);
      if (r.order) setForm({ name: r.order.name, address: r.order.address, country: r.order.country, contact: r.order.contact });
    }).catch(() => setOrder(null));
  }, [owner, blockId]);

  async function save() {
    setError(null);
    try {
      const r = await api<{ order: Order }>("/api/orders", { method: "POST", body: JSON.stringify({ owner, blockId, ...form }) });
      setOrder(r.order);
      setEditing(false);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (order === undefined) return <span className="spinner" aria-label="Loading your order" />;
  if (order && !editing) {
    return (
      <div className="stack" style={{ gap: 6 }} data-testid="order-status">
        <span className={`pill ${order.shipped ? "bg-cream" : "bg-butter"}`} style={{ alignSelf: "flex-start" }}>{order.shipped ? "sent" : "waiting to be sent"}</span>
        <p className="small" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{order.name}{"\n"}{order.address}{"\n"}{order.country}</p>
        {order.shipped && order.tracking && <p className="small">Tracking: <strong>{order.tracking}</strong></p>}
        {!order.shipped && <button type="button" className="btn small" style={{ alignSelf: "flex-start" }} onClick={() => setEditing(true)}>Change address</button>}
      </div>
    );
  }
  return (
    <form className="stack" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <p className="small strong">Where should it be sent? Only the seller sees this.</p>
      <input className="input" aria-label="Full name" placeholder="Full name" autoComplete="name" value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      <textarea className="textarea" rows={3} aria-label="Address" placeholder="Street, city, postcode" autoComplete="street-address" value={form.address} maxLength={400} onChange={(e) => setForm({ ...form, address: e.target.value })} />
      <input className="input" aria-label="Country" placeholder="Country" autoComplete="country-name" value={form.country} maxLength={60} onChange={(e) => setForm({ ...form, country: e.target.value })} />
      <input className="input" aria-label="Contact for delivery (optional)" placeholder="Phone or email for the courier (optional)" value={form.contact} maxLength={120} onChange={(e) => setForm({ ...form, contact: e.target.value })} />
      {error && <p role="alert" className="notice bad">{error}</p>}
      <button type="submit" className="btn primary block">Save delivery address</button>
    </form>
  );
}
