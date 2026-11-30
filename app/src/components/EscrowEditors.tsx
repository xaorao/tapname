"use client";

import { useState } from "react";
import type { AskBlock, BookingBlock, CommissionBlock } from "@/lib/blocks";
import { refuse } from "@/lib/refuse";

const price = (cents: number, set: (v: number) => void, label: string) => (
  <label className="stack" style={{ gap: 4, width: 110 }}>
    <span className="label">Price ($)</span>
    <input className="input" inputMode="decimal" aria-label={label} defaultValue={cents / 100}
      onBlur={(e) => {
        const v = Math.round(Number(e.target.value) * 100);
        if (Number.isFinite(v) && v >= 50 && v <= 50_000) set(v);
        else refuse(e.target, String(cents / 100), "Type an amount from $0.50 to $500.");
      }} />
  </label>
);

export const slotLabel = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

/** A paid session at a time the owner offers. The buyer's money waits in escrow until the session time has passed. */
export function BookingEditor({ block, onChange }: { block: BookingBlock; onChange: (c: Partial<BookingBlock>) => void }) {
  const [when, setWhen] = useState("");
  const [soon, setSoon] = useState(false);
  const add = () => {
    const t = new Date(when);
    if (Number.isNaN(t.getTime())) return;
    // a time under an hour away could never be booked, so it is not added
    if (t.getTime() < Date.now() + 3600_000) return setSoon(true);
    setSoon(false);
    t.setSeconds(0, 0);
    const iso = t.toISOString();
    if (!block.slots.includes(iso)) onChange({ slots: [...block.slots, iso].sort() });
    setWhen("");
  };
  return (
    <>
      <label className="stack" style={{ gap: 4 }}>
        <span className="label">What the session is</span>
        <textarea className="textarea" rows={2} value={block.body} maxLength={300} onChange={(e) => onChange({ body: e.target.value })} />
      </label>
      <div className="row" style={{ alignItems: "flex-end" }}>
        {price(block.price, (v) => onChange({ price: v }), "Session price in dollars")}
        <label className="stack" style={{ gap: 4, width: 96 }}>
          <span className="label">Minutes</span>
          <input className="input" inputMode="numeric" aria-label="Session minutes" value={block.minutes} onChange={(e) => onChange({ minutes: Math.max(10, Math.min(480, Number(e.target.value.replace(/\D/g, "")) || 10)) })} />
        </label>
        <label className="stack grow" style={{ gap: 4 }}>
          <span className="label">Free cancel until (hours before)</span>
          <input className="input" inputMode="numeric" aria-label="Cancel hours" value={block.cancelHours} onChange={(e) => onChange({ cancelHours: Math.min(168, Number(e.target.value.replace(/\D/g, "")) || 0) })} />
        </label>
      </div>
      <div className="row" style={{ alignItems: "flex-end" }}>
        <label className="stack" style={{ gap: 4, width: 130 }}>
          <span className="label">Package: sessions</span>
          <input className="input" inputMode="numeric" aria-label="Sessions in a package" value={block.packSessions || ""} placeholder="none" onChange={(e) => onChange({ packSessions: Math.min(20, Number(e.target.value.replace(/\D/g, "")) || 0) })} />
        </label>
        <label className="stack grow" style={{ gap: 4 }}>
          <span className="label">Package price ($)</span>
          <input className="input" inputMode="decimal" aria-label="Package price in dollars" defaultValue={block.packPrice ? block.packPrice / 100 : ""}
            onBlur={(e) => {
              const v = Math.round(Number(e.target.value) * 100);
              if (Number.isFinite(v) && v >= 0 && v <= 50_000) onChange({ packPrice: v });
              else refuse(e.target, block.packPrice ? String(block.packPrice / 100) : "", "Type a package price up to $500, or leave it blank.");
            }} />
        </label>
      </div>
      {block.packSessions >= 2 && block.packPrice < 50 && <p className="notice warn">Give the package a price of at least $0.50, or clear the sessions.</p>}
      <fieldset className="stack" style={{ gap: 6, border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ padding: 0, marginBottom: 4 }}>Times you offer (your local time)</legend>
        <p className="small muted" style={{ margin: 0 }}>A time can be booked until an hour before it starts.</p>
        <div className="row">
          <input className="input" type="datetime-local" aria-label="A time you offer" value={when} onChange={(e) => { setWhen(e.target.value); setSoon(false); }} />
          <button type="button" className="btn small primary" onClick={add} disabled={!when}>Add time</button>
        </div>
        {soon && <p className="notice warn" role="alert">Pick a time at least an hour from now. Sooner than that, nobody could book it.</p>}
        {block.slots.length === 0 && <p className="notice warn">No times yet. People cannot book until you add one.</p>}
        <div className="row wrap">
          {block.slots.map((s) => (
            <span key={s} className="pill" style={{ gap: 8 }}>
              {slotLabel(s)}
              <button type="button" aria-label={`Remove ${slotLabel(s)}`} onClick={() => onChange({ slots: block.slots.filter((x) => x !== s) })} style={{ border: 0, background: "transparent", fontWeight: 900, minWidth: 24, minHeight: 24 }}>×</button>
            </span>
          ))}
        </div>
      </fieldset>
      <p className="small muted">The buyer&apos;s money waits in escrow. You can collect it an hour after the session starts, or refund it any time before.</p>
    </>
  );
}

/** A paid question. The asker pays into escrow, and the answer is revealed to them when they release the payment. */
export function AskEditor({ block, onChange }: { block: AskBlock; onChange: (c: Partial<AskBlock>) => void }) {
  return (
    <>
      <label className="stack" style={{ gap: 4 }}>
        <span className="label">What people can ask you</span>
        <textarea className="textarea" rows={2} value={block.body} maxLength={300} onChange={(e) => onChange({ body: e.target.value })} />
      </label>
      <div className="row" style={{ alignItems: "flex-end" }}>
        {price(block.price, (v) => onChange({ price: v }), "Answer price in dollars")}
        <label className="stack grow" style={{ gap: 4 }}>
          <span className="label">Days you have to answer</span>
          <input className="input" inputMode="numeric" aria-label="Days to answer" value={block.days} onChange={(e) => onChange({ days: Math.max(1, Math.min(30, Number(e.target.value.replace(/\D/g, "")) || 1)) })} />
        </label>
      </div>
      <p className="small muted">The asker&apos;s money waits in escrow. You are paid when they open your answer. If you do not answer in time, they get it back.</p>
    </>
  );
}

/** A commission: what is made, the steps with a price each, and how long the seller has. */
export function CommissionEditor({ block, onChange }: { block: CommissionBlock; onChange: (c: Partial<CommissionBlock>) => void }) {
  const setStage = (i: number, c: Partial<CommissionBlock["stages"][number]>) => onChange({ stages: block.stages.map((x, k) => (k === i ? { ...x, ...c } : x)) });
  return (
    <>
      <label className="stack" style={{ gap: 4 }}>
        <span className="label">What you make, and what you need from the buyer</span>
        <textarea className="textarea" rows={2} value={block.body} maxLength={400} onChange={(e) => onChange({ body: e.target.value })} />
      </label>
      <fieldset className="stack" style={{ gap: 6, border: 0, padding: 0, margin: 0 }}>
        <legend className="label">Steps: the buyer pays all of them up front and releases each one when they have seen it</legend>
        {block.stages.map((st, i) => (
          <div key={i} className="row" style={{ alignItems: "flex-end", gap: 6 }}>
            <label className="stack grow" style={{ gap: 2 }}>
              <span className="small muted">Step {i + 1}</span>
              <input className="input" aria-label={`Step ${i + 1} title`} value={st.title} maxLength={60} onChange={(e) => setStage(i, { title: e.target.value })} />
            </label>
            <label className="stack" style={{ gap: 2, width: 84 }}>
              <span className="small muted">$</span>
              <input className="input" inputMode="decimal" aria-label={`Step ${i + 1} dollars`} defaultValue={st.price / 100}
                onBlur={(e) => {
                  const v = Math.round(Number(e.target.value) * 100);
                  if (Number.isFinite(v) && v >= 50 && v <= 50_000) setStage(i, { price: v });
                  else refuse(e.target, String(st.price / 100), "Each step costs from $0.50 to $500.");
                }} />
            </label>
            {block.stages.length > 2 && <button type="button" className="btn small" aria-label={`Remove step ${i + 1}`} onClick={() => onChange({ stages: block.stages.filter((_, k) => k !== i) })}>×</button>}
          </div>
        ))}
        {block.stages.length < 4 && <button type="button" className="btn small dashed" style={{ alignSelf: "flex-start" }} onClick={() => onChange({ stages: [...block.stages, { title: `Step ${block.stages.length + 1}`, price: 1000 }] })}>Add a step</button>}
      </fieldset>
      <label className="stack" style={{ gap: 4, width: 200 }}>
        <span className="label">Days to deliver everything</span>
        <input className="input" inputMode="numeric" aria-label="Days to deliver" value={block.days} onChange={(e) => onChange({ days: Math.max(1, Math.min(90, Number(e.target.value.replace(/\D/g, "")) || 1)) })} />
      </label>
      <p className="small muted">Deliver each step from Money, then Deals. A step you have not delivered and the buyer has not released goes back to them after the last day.</p>
    </>
  );
}
