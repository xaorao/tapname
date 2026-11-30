"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/account";
import { timeAgo } from "@/lib/format";
import { formatQie, formatUsd } from "@/lib/price";

export type ActivityRow = {
  tx: string;
  time: number;
  direction: "in" | "out";
  token: string;
  amount: string;
  cents: number | null;
  kind: "payment" | "released" | "held" | "back" | "pledge" | "stream" | "trial" | "transfer";
  title: string;
  note?: string;
  href: string;
  fromHeld?: boolean;
};

const TINT: Record<ActivityRow["kind"], string> = {
  payment: "bg-mint", released: "bg-cream", held: "bg-butter", back: "bg-butter", pledge: "bg-lavender", stream: "bg-lavender", trial: "bg-pink-soft", transfer: "bg-cream",
};

const amountText = (r: ActivityRow) =>
  r.token === "QIE" ? `${formatQie(BigInt(r.amount))} QIE` : `$${(Number(r.amount) / 1e6).toFixed(Number(r.amount) % 10_000 === 0 ? 2 : 3)}`;

/** One line of money in or out: who, what, how much, when, and where to check it. */
function Line({ r }: { r: ActivityRow }) {
  const external = r.href.startsWith("http");
  const body = (
    <>
      <span className={`icon-tile ${TINT[r.kind]}`} style={{ borderRadius: "50%", width: 38, height: 38, fontWeight: 900, flexShrink: 0 }} aria-hidden>
        {r.direction === "in" ? "↓" : "↑"}
      </span>
      <span className="stack grow" style={{ gap: 0, minWidth: 0 }}>
        <span className="strong" style={{ fontSize: 14, overflowWrap: "anywhere" }}>{r.title}</span>
        <span className="small muted" style={{ fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {r.note ? `“${r.note}” · ` : ""}{r.fromHeld ? "already held, not taken again · " : ""}{timeAgo(r.time)}
        </span>
      </span>
      <span className="stack" style={{ gap: 0, alignItems: "flex-end", flexShrink: 0 }}>
        <span className="strong" style={{ fontSize: 14 }} data-testid="activity-amount">
          {r.fromHeld ? "" : r.direction === "in" ? "+" : "−"}{amountText(r)}
        </span>
        {r.cents !== null && r.token === "QIE" && <span className="small muted" style={{ fontSize: 11.5 }}>about {formatUsd(r.cents)}</span>}
      </span>
    </>
  );
  const style = { textDecoration: "none", borderRadius: 20, padding: "8px 12px", minHeight: 60, gap: 10 } as const;
  const tags = { "data-testid": "activity-row", "data-kind": r.kind, "data-direction": r.direction };
  return external ? (
    <a href={r.href} target="_blank" rel="noopener noreferrer" className="card flat row" style={style} {...tags}>{body}</a>
  ) : (
    <Link href={r.href} className="card flat row" style={style} {...tags}>{body}</Link>
  );
}

/** The account's money in and out, newest first. With `more`, it reads further back on request. */
export function Activity({ limit = 30, more = false }: { limit?: number; more?: boolean }) {
  const [rows, setRows] = useState<ActivityRow[] | null>(null);
  const [outside, setOutside] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [end, setEnd] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (before?: number) => {
    setBusy(true);
    try {
      const r = await api<{ rows: ActivityRow[]; outsideChecked: boolean }>(`/api/activity?limit=${limit}${before ? `&before=${before}` : ""}`);
      setRows((old) => (before && old ? [...old, ...r.rows.filter((x) => !old.some((o) => o.tx === x.tx && o.title === x.title))] : r.rows));
      setOutside(r.outsideChecked);
      if (before && r.rows.length < limit) setEnd(true);
      if (!before && r.rows.length < limit) setEnd(true);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, [limit]);

  useEffect(() => {
    void load();
    // new money shows up without reloading, as the balance above it does
    const t = setInterval(() => void load(), 8000);
    return () => clearInterval(t);
  }, [load]);

  if (error && !rows) return <p className="notice bad" role="alert">Your activity could not be read just now: {error}</p>;
  if (!rows) return <p className="small muted" data-testid="activity-loading">Reading your activity…</p>;
  return (
    <div className="stack" style={{ gap: 8 }} data-testid="activity">
      {!outside && <p className="small muted">Money sent from outside Tapname may take a moment to show.</p>}
      {rows.length === 0 && <p className="notice center">Nothing yet. Money you receive or send shows up here.</p>}
      {rows.map((r) => <Line key={`${r.tx}-${r.title}-${r.token}`} r={r} />)}
      {more && !end && rows.length > 0 && (
        <button type="button" className="btn ghost" disabled={busy} onClick={() => void load(rows[rows.length - 1].time)}>{busy ? "Reading…" : "Show older"}</button>
      )}
    </div>
  );
}
