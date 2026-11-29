"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell, ScreenHeader } from "@/components/AppShell";
import { api } from "@/lib/account";
import { plural } from "@/lib/format";
import { formatUsd } from "@/lib/price";

type BlockStat = { id: string; title: string; type: string; clicks: number; rate: number | null; cents: number; payments: number };
type Stats = {
  days: number;
  views: number;
  clicks: number;
  cents: number;
  payments: number;
  payRate: number | null;
  byDay: { day: number; views: number; cents: number }[];
  blocks: BlockStat[];
  other: { cents: number; payments: number };
  escrow: { cents: number; payments: number };
};

const RANGES = [7, 30, 90] as const;

/** A row of bars, one per day. The exact numbers are in the list beside it for people who cannot see the bars. */
function Bars({ data, label, color }: { data: number[]; label: string; color: string }) {
  const max = Math.max(1, ...data);
  return (
    <div role="img" aria-label={label} style={{ display: "flex", alignItems: "flex-end", gap: data.length > 40 ? 1 : 3, height: 64 }}>
      {data.map((v, i) => (
        <span key={i} style={{ flex: 1, minWidth: 1, height: `${Math.max(v > 0 ? 8 : 2, (v / max) * 100)}%`, background: v > 0 ? color : "color-mix(in srgb, var(--text) 18%, transparent)", borderRadius: 3 }} />
      ))}
    </div>
  );
}

function StatsScreen() {
  const [days, setDays] = useState<(typeof RANGES)[number]>(7);
  const [s, setS] = useState<Stats | null>(null);
  useEffect(() => {
    setS(null);
    api<{ stats: Stats }>(`/api/stats?days=${days}`).then((r) => setS(r.stats)).catch(() => setS(null));
  }, [days]);
  const sources = s ? [...s.blocks.filter((b) => b.payments > 0), ...(s.escrow.payments ? [{ id: "escrow", title: "Bookings and paid questions", type: "", clicks: 0, rate: null, ...s.escrow }] : []), ...(s.other.payments ? [{ id: "other", title: "Sent straight to you", type: "", clicks: 0, rate: null, ...s.other }] : [])].sort((a, b) => b.cents - a.cents) : [];

  return (
    <>
      <ScreenHeader back="/app/money" jp="すうじ" title="How your page is doing" />
      <div role="radiogroup" aria-label="Period" className="row" style={{ gap: 6 }}>
        {RANGES.map((d) => (
          <button key={d} type="button" role="radio" aria-checked={days === d} className={`pill ${days === d ? "bg-butter" : ""}`} style={{ minHeight: 34, cursor: "pointer" }} onClick={() => setDays(d)}>{d} days</button>
        ))}
      </div>
      {!s && <p className="small muted center">Loading…</p>}
      {s && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {(
              [
                ["Page views", String(s.views), "views", ""],
                ["Clicks on blocks", String(s.clicks), "clicks", ""],
                ["Received", formatUsd(s.cents), "cents", ""],
                ["Payments", String(s.payments), "payments", s.payRate === null ? "" : `${s.payRate}% of views`],
              ] as const
            ).map(([label, value, id, note]) => (
              <div key={id} className="card flat stack" style={{ borderRadius: 18, gap: 0, padding: "10px 12px" }} data-testid={`stat-${id}`}>
                <span className="small muted" style={{ fontSize: 12 }}>{label}</span>
                <span className="display" style={{ fontSize: 19 }}>{value}</span>
                {note && <span className="small muted" style={{ fontSize: 12 }}>{note}</span>}
              </div>
            ))}
          </div>
          <section className="card stack" style={{ borderRadius: 22, gap: 8 }} aria-label="Day by day">
            <span className="label">Views each day</span>
            <Bars data={s.byDay.map((d) => d.views)} label={`Page views on each of the last ${s.days} days, ${s.views} in total`} color="var(--lavender)" />
            <span className="label">Money each day</span>
            <Bars data={s.byDay.map((d) => d.cents)} label={`Money received on each of the last ${s.days} days, ${formatUsd(s.cents)} in total`} color="var(--pink)" />
          </section>
          <section className="card stack" style={{ borderRadius: 22, gap: 8 }} aria-label="Where the money came from">
            <h2 className="strong" style={{ fontSize: 14 }}>Where the money came from</h2>
            {sources.length === 0 && <p className="small muted">No payments in this period.</p>}
            {sources.map((b) => (
              <div key={b.id} className="row between" data-testid="source">
                <span className="small strong" style={{ overflowWrap: "anywhere" }}>{b.title}</span>
                <span className="small" style={{ whiteSpace: "nowrap" }}>{formatUsd(b.cents)} · {plural(b.payments, "payment")}</span>
              </div>
            ))}
          </section>
          <section className="card stack" style={{ borderRadius: 22, gap: 8 }} aria-label="Clicks on each block">
            <h2 className="strong" style={{ fontSize: 14 }}>Clicks on each block</h2>
            {s.blocks.map((b) => (
              <div key={b.id} className="row between" data-testid="block-stat">
                <span className="small strong" style={{ overflowWrap: "anywhere" }}>{b.title}</span>
                <span className="small" style={{ whiteSpace: "nowrap" }}>{plural(b.clicks, "click")}{b.rate !== null ? ` · ${b.rate}%` : ""}</span>
              </div>
            ))}
            <p className="small muted" style={{ fontSize: 12 }}>The percentage is clicks for every hundred page views. Your own visits are not counted. No visitor is identified.</p>
          </section>
        </>
      )}
      <Link href="/app/audience" className="btn bg-cream block">See your audience</Link>
    </>
  );
}

export default function StatsPage() {
  return <AppShell tabs={false} needsPage>{() => <StatsScreen />}</AppShell>;
}
