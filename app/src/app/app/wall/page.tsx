"use client";

import Link from "next/link";
import { useState } from "react";
import { AppShell, ScreenHeader } from "@/components/AppShell";
import { api } from "@/lib/account";
import { plural, timeAgo } from "@/lib/format";
import { formatUsd } from "@/lib/price";
import { type Payment, useDashboard } from "@/lib/useDashboard";

function Entry({ p, onChange }: { p: Payment; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(p.reply ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(body: { reply?: string; hidden?: boolean }) {
    setBusy(true);
    setError(null);
    try {
      await api("/api/wall", { method: "POST", body: JSON.stringify({ receiptId: p.id, ...body }) });
      setOpen(false);
      onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="card stack" style={{ borderRadius: 20, gap: 8, boxShadow: "0 4px 0 var(--ink)" }} data-testid="wall-entry">
      <div className="row between" style={{ alignItems: "flex-start" }}>
        <p style={{ fontSize: 14, fontWeight: 700, overflowWrap: "anywhere" }}>
          <strong>{p.who}</strong> sent {formatUsd(p.cents)}
          {p.body ? <>: &ldquo;{p.body}&rdquo;</> : null}
        </p>
        <Link href={`/r/${p.id}`} className="pill" style={{ textDecoration: "none" }}>No. {p.id}</Link>
      </div>
      <div className="row wrap" style={{ gap: 6 }}>
        <span className="small muted">{timeAgo(p.time)}</span>
        {p.private && <span className="pill bg-lavender">private note: only you see it</span>}
        {p.anonymous && <span className="pill bg-butter">name hidden from others</span>}
        {p.hidden && <span className="pill">you hid this note</span>}
      </div>
      {p.reply && !open && <p className="pill bg-pink-soft" style={{ alignSelf: "flex-start", whiteSpace: "normal", borderRadius: "4px 14px 14px 14px" }}>You: {p.reply}</p>}
      {open ? (
        <form className="stack" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); void save({ reply: text }); }}>
          <label className="sr-only" htmlFor={`reply-${p.id}`}>Your thanks to {p.who}</label>
          <textarea id={`reply-${p.id}`} className="textarea" rows={2} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} placeholder="Thank you so much!" autoFocus />
          {error && <p role="alert" className="notice bad">{error}</p>}
          <div className="row">
            <button type="submit" className="btn small primary" disabled={busy}>Post thanks</button>
            <button type="button" className="btn small" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <div className="row wrap">
          <button type="button" className="btn small bg-pink-soft" onClick={() => setOpen(true)}>{p.reply ? "Edit thanks" : "Say thanks"}</button>
          {p.body && !p.private && (
            <button type="button" className="btn small" disabled={busy} onClick={() => save({ hidden: !p.hidden })}>{p.hidden ? "Show note again" : "Hide note"}</button>
          )}
        </div>
      )}
    </article>
  );
}

function Wall() {
  const { data, error, reload } = useDashboard(6000);
  return (
    <>
      <ScreenHeader jp="ありがとうの かべ" title="Your thank-you wall" />
      <div className="row wrap" style={{ gap: 8 }}>
        <span className="pill bg-mint">every entry is a real payment</span>
        <span className="pill">{plural(data?.totals.supporters ?? 0, "person", "people")} · {formatUsd(data?.totals.cents ?? 0)}</span>
      </div>
      {error && <p className="notice bad" role="alert">{error}</p>}
      <div className="stack grow">
        {data && data.recent.length === 0 && (
          <p className="notice center">Your wall is empty for now. When someone pays you, they appear here and you can thank them.</p>
        )}
        {data?.recent.map((p) => <Entry key={`${p.id}-${p.reply}-${p.hidden}`} p={p} onChange={reload} />)}
      </div>
    </>
  );
}

export default function WallPage() {
  return <AppShell needsPage>{() => <Wall />}</AppShell>;
}
