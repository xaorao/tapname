"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/account";
import { type ProductBlock, blockRef } from "@/lib/blocks";
import type { Signer } from "@/lib/send";
import { SharesEditor } from "./SharesEditor";
import type { Address } from "viem";
import { refuse } from "@/lib/refuse";

type Current = { ready: boolean; stock?: number | null; kind?: "file" | "link" | "text" | "keys" | "parcel"; secret?: string | null; file?: { id: string; name: string; size: number } | null };

const size = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * What a product hands to a buyer: a file, a private link, or some text. It is saved apart from the page,
 * on the server, and is only ever sent to the owner and to accounts that paid.
 */
export function ProductEditor({ owner, signer, block, others, onChange, beforeSave }: { owner: Address; signer: Signer; block: ProductBlock; others: { id: string; title: string }[]; onChange: (c: Partial<ProductBlock>) => void; beforeSave: () => Promise<void> }) {
  const [current, setCurrent] = useState<Current | null>(null);
  const [secret, setSecretRaw] = useState("");
  // What the owner types always wins over what is still loading from the server.
  const touched = useRef(false);
  const setSecret = (v: string) => {
    touched.current = true;
    setSecretRaw(v);
  };
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    // a product just added is saved to the page first, so the server knows it before being asked about it
    beforeSave()
      .then(() => api<Current>(`/api/products?owner=${owner}&block=${block.id}`))
      .then((c) => {
        setCurrent(c);
        if (c.secret && !touched.current) setSecretRaw(c.secret);
      })
      .catch(() => setCurrent({ ready: false }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per product; beforeSave is stable in practice
  }, [owner, block.id]);

  async function save(body: { kind: "file" | "link" | "text" | "keys" | "parcel"; fileId?: string; secret?: string }) {
    setBusy(true);
    setMessage(null);
    try {
      await beforeSave(); // the product must be on the page before something can be attached to it
      await api("/api/products", { method: "PUT", body: JSON.stringify({ blockId: block.id, ...body }) });
      setCurrent(await api<Current>(`/api/products?owner=${owner}&block=${block.id}`));
      if (body.kind === "keys") setSecretRaw("");
      setMessage({ ok: true, text: "Saved. Buyers get this the moment they pay." });
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function upload(file: File) {
    setBusy(true);
    setMessage(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/files", { method: "POST", body: form });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "The upload failed.");
      await save({ kind: "file", fileId: json.id });
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
      setBusy(false);
    }
  }

  return (
    <>
      <label className="stack" style={{ gap: 4 }}>
        <span className="label">What it is</span>
        <textarea className="textarea" rows={2} value={block.body} maxLength={400} onChange={(e) => onChange({ body: e.target.value })} />
      </label>
      <div className="row" style={{ alignItems: "flex-end" }}>
        <label className="stack" style={{ gap: 4, width: 110 }}>
          <span className="label">Price ($)</span>
          <input className="input" inputMode="decimal" aria-label="Price in dollars" defaultValue={block.price / 100}
            onBlur={(e) => {
              const v = Math.round(Number(e.target.value) * 100);
              if (Number.isFinite(v) && v >= 50 && v <= 50_000) onChange({ price: v });
              else refuse(e.target, String(block.price / 100), "Type an amount from $0.50 to $500.");
            }} />
        </label>
        <label className="stack grow" style={{ gap: 4 }}>
          <span className="label">Small print (optional)</span>
          <input className="input" value={block.detail} maxLength={60} onChange={(e) => onChange({ detail: e.target.value })} placeholder="PDF, 24 pages" />
        </label>
      </div>
      <div className="row" style={{ alignItems: "flex-end" }}>
        <label className="stack" style={{ gap: 4, width: 130 }}>
          <span className="label">Most buyers (blank: no limit)</span>
          <input className="input" inputMode="numeric" aria-label="Most buyers" value={block.limit || ""} onChange={(e) => onChange({ limit: Math.min(1_000_000, Number(e.target.value.replace(/\D/g, "")) || 0) })} />
        </label>
        <label className="stack grow" style={{ gap: 4 }}>
          <span className="label">Sale ends (blank: never)</span>
          <input className="input" type="datetime-local" aria-label="Sale ends" value={block.endsAt ? new Date(Date.parse(block.endsAt) - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : ""}
            onChange={(e) => {
              if (!e.target.value) return onChange({ endsAt: "" });
              const t = new Date(e.target.value);
              if (Number.isNaN(t.getTime())) return;
              t.setSeconds(0, 0);
              onChange({ endsAt: t.toISOString() });
            }} />
        </label>
      </div>
      {others.length > 0 && (
        <label className="stack" style={{ gap: 4 }}>
          <span className="label">Offer an extra on the pay screen</span>
          <select className="input" aria-label="Extra to offer" value={block.bump} onChange={(e) => onChange({ bump: e.target.value })}>
            <option value="">Nothing</option>
            {others.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
          </select>
        </label>
      )}
      <label className="row" style={{ gap: 8, minHeight: 40 }}>
        <input type="checkbox" checked={block.flexible} onChange={(e) => onChange({ flexible: e.target.checked })} style={{ width: 20, height: 20 }} />
        <span className="small" style={{ fontSize: 13 }}>Let people pay more if they want (the price is the least)</span>
      </label>
      <fieldset className="stack" style={{ gap: 8, border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ padding: 0, marginBottom: 6 }}>What the buyer gets</legend>
        <div className="row wrap" role="radiogroup" aria-label="What the buyer gets">
          {(["file", "link", "text", "keys", "parcel"] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={block.gives === k} className={`btn small ${block.gives === k ? "accent" : ""}`} onClick={() => onChange({ gives: k })}>
              {k === "file" ? "A file" : k === "link" ? "A private link" : k === "text" ? "Some text" : k === "keys" ? "Licence keys" : "A parcel I post"}
            </button>
          ))}
        </div>
        {block.gives === "file" && (
          <>
            {current?.file && <p className="small">Attached: <strong>{current.file.name}</strong> ({size(current.file.size)})</p>}
            <label className="btn small dashed" style={{ alignSelf: "flex-start" }}>
              {busy ? "Uploading…" : current?.file ? "Replace the file" : "Choose a file (up to 25 MB)"}
              <input type="file" className="sr-only" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
            </label>
          </>
        )}
        {block.gives === "parcel" && (
          <>
            <p className="small">After paying, the buyer gives a delivery address that only you and they can see. Say in the small print where you send to.</p>
            {current?.kind === "parcel" ? (
              <Link href="/app/orders" className="btn small">See parcels to send</Link>
            ) : (
              <button type="button" className="btn small primary" style={{ alignSelf: "flex-start" }} disabled={busy} onClick={() => save({ kind: "parcel" })}>Start selling this</button>
            )}
          </>
        )}
        {block.gives !== "file" && block.gives !== "parcel" && (
          <>
            {block.gives === "link" ? (
              <input className="input" type="url" inputMode="url" aria-label="Private link" value={secret} maxLength={500} onChange={(e) => setSecret(e.target.value)} placeholder="https://" />
            ) : block.gives === "keys" ? (
              <>
                <p className="small">{current?.stock ?? 0} unused keys in stock. Each buyer gets one of their own.</p>
                <textarea className="textarea mono" rows={4} aria-label="Licence keys, one per line" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={"AAAA-BBBB-CCCC\nDDDD-EEEE-FFFF"} />
              </>
            ) : (
              <textarea className="textarea" rows={3} aria-label="Text for buyers" value={secret} maxLength={4000} onChange={(e) => setSecret(e.target.value)} placeholder="A recipe, a thank-you, instructions…" />
            )}
            <button type="button" className="btn small primary" style={{ alignSelf: "flex-start" }} disabled={busy} onClick={() => save({ kind: block.gives, secret })}>
              {busy ? "Saving…" : block.gives === "keys" ? "Add these keys" : "Save what buyers get"}
            </button>
          </>
        )}
        {current && !current.ready && !message && <p className="notice warn">Nothing is attached yet. People cannot buy this until something is.</p>}
        <SharesEditor signer={signer} refHash={blockRef(owner, block.id)} />
        <Link href="/app/codes" className="small strong" style={{ minHeight: 32, display: "inline-flex", alignItems: "center" }}>Discount codes</Link>
        {message && <p className={`notice ${message.ok ? "good" : "bad"}`} role={message.ok ? "status" : "alert"}>{message.text}</p>}
      </fieldset>
    </>
  );
}
