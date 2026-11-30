"use client";

import Link from "next/link";
import type { EventBlock } from "@/lib/blocks";
import { refuse } from "@/lib/refuse";

/** An event: when, where, the ticket price (or free) and how many can come. */
export function EventEditor({ block, onChange }: { block: EventBlock; onChange: (c: Partial<EventBlock>) => void }) {
  const d = new Date(block.startsAt);
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  return (
    <>
      <label className="stack" style={{ gap: 4 }}>
        <span className="label">What it is</span>
        <textarea className="textarea" rows={2} value={block.body} maxLength={400} onChange={(e) => onChange({ body: e.target.value })} />
      </label>
      <label className="stack" style={{ gap: 4 }}>
        <span className="label">Starts (your local time)</span>
        <input className="input" type="datetime-local" aria-label="Event start" value={local}
          onChange={(e) => {
            const t = new Date(e.target.value);
            if (Number.isNaN(t.getTime())) return;
            t.setSeconds(0, 0);
            onChange({ startsAt: t.toISOString() });
          }} />
      </label>
      <label className="stack" style={{ gap: 4 }}>
        <span className="label">Where (a place, or a link for an online event)</span>
        <input className="input" value={block.place} maxLength={200} onChange={(e) => onChange({ place: e.target.value })} />
      </label>
      <label className="stack" style={{ gap: 4 }}>
        <span className="label">City (so people nearby can find it; blank for online)</span>
        <input className="input" aria-label="City" value={block.city} maxLength={40} onChange={(e) => onChange({ city: e.target.value.replace(/[<>]/g, "") })} />
      </label>
      <div className="row" style={{ alignItems: "flex-end" }}>
        <label className="stack" style={{ gap: 4, width: 130 }}>
          <span className="label">Ticket ($, 0 is free)</span>
          <input className="input" inputMode="decimal" aria-label="Ticket price in dollars" defaultValue={block.price / 100}
            onBlur={(e) => {
              const v = Math.round(Number(e.target.value) * 100);
              if (Number.isFinite(v) && (v === 0 || (v >= 50 && v <= 50_000))) onChange({ price: v });
              else refuse(e.target, String(block.price / 100), "Type 0 for a free ticket, or an amount from $0.50 to $500.");
            }} />
        </label>
        <label className="stack grow" style={{ gap: 4 }}>
          <span className="label">Most guests (blank: no limit)</span>
          <input className="input" inputMode="numeric" aria-label="Most guests" value={block.capacity || ""} onChange={(e) => onChange({ capacity: Math.min(100_000, Number(e.target.value.replace(/\D/g, "")) || 0) })} />
        </label>
      </div>
      <Link href="/app/checkin" className="btn small" style={{ alignSelf: "flex-start" }}>Check guests in</Link>
    </>
  );
}
