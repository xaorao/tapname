"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { encodeFunctionData } from "viem";
import { AppShell, ScreenHeader } from "@/components/AppShell";
import { LocalTime } from "@/components/LocalTime";
import { escrowAbi } from "@/lib/abi";
import { api, type Account } from "@/lib/account";
import { ADDR } from "@/lib/config";
import { formatUsd } from "@/lib/price";
import { sendCalls } from "@/lib/send";
import { plural } from "@/lib/format";

type About = { kind: "booking"; title: string; slot: string; minutes: number } | { kind: "ask"; title: string } | { kind: "unknown"; title: string };
type Deal = {
  id: number;
  side: "buyer" | "seller";
  other: string;
  about: About;
  cents: number;
  state: "open" | "released" | "refunded";
  cancelBy: number;
  releaseAt: number;
  expiresAt: number;
  receiptId: number | null;
  question: string;
  answer: string | null;
  answered: boolean;
  file: { name: string; size: number } | null;
};
type Action = "release" | "claim" | "cancel" | "refund" | "expire";

const days = (until: number, now: number) => Math.max(0, Math.ceil((until - now) / 86400));

function Card({ d, account, onChange }: { d: Deal; account: Account; onChange: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState(d.answer ?? "");
  const [fileId, setFileId] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(d.file?.name ?? null);
  const now = Math.floor(Date.now() / 1000);
  const open = d.state === "open";
  const expired = open && now >= d.expiresAt;

  async function act(a: Action) {
    setBusy(a);
    setError(null);
    try {
      await sendCalls(account, [{ target: ADDR.escrow, value: 0n, data: encodeFunctionData({ abi: escrowAbi, functionName: a, args: [BigInt(d.id)] }) }]);
      onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  async function sendAnswer() {
    setBusy("answer");
    setError(null);
    try {
      await api("/api/deals", { method: "POST", body: JSON.stringify({ dealId: d.id, answer, ...(fileId ? { fileId } : {}) }) });
      onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  async function attach(file: File) {
    setBusy("upload");
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/files", { method: "POST", body: form });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "The upload failed.");
      setFileId(json.id);
      setFileName(json.name);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  const btn = (a: Action, label: string, cls = "") => (
    <button type="button" className={`btn small ${cls}`} disabled={busy !== null} onClick={() => act(a)}>{busy === a ? "Working…" : label}</button>
  );
  const status = d.state === "released" ? ["paid out", "bg-mint"] : d.state === "refunded" ? ["refunded", ""] : expired ? ["time is up", "bg-butter"] : ["held in escrow", "bg-lavender"];

  return (
    <article className="card stack" style={{ borderRadius: 20, gap: 8, boxShadow: "0 4px 0 var(--ink)" }} data-testid="deal">
      <div className="row between" style={{ alignItems: "flex-start" }}>
        <span className="strong" style={{ fontSize: 14.5, overflowWrap: "anywhere" }}>{d.about.title}</span>
        <span className={`pill ${status[1]}`}>{status[0]}</span>
      </div>
      <p className="small">
        {d.side === "buyer" ? `You paid ${formatUsd(d.cents)} for ${d.other}` : `${d.other} paid ${formatUsd(d.cents)}`}
        {d.about.kind === "booking" && <> · <LocalTime iso={d.about.slot} long /> · {d.about.minutes} minutes</>}
      </p>
      {d.question && <p className="card flat" style={{ fontSize: 13.5, fontWeight: 700, padding: "8px 12px", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{d.side === "buyer" ? "You: " : `${d.other}: `}{d.question}</p>}

      {d.side === "buyer" && d.about.kind === "ask" && (
        d.state === "released" && d.answer ? (
          <>
            <p className="card flat bg-mint" style={{ fontSize: 14, fontWeight: 700, padding: "8px 12px", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }} data-testid="answer">{d.answer}</p>
            {d.file && <a href={`/api/deals/file?deal=${d.id}`} className="btn small primary" download style={{ alignSelf: "flex-start" }}>Download {d.file.name}</a>}
          </>
        ) : open && d.answered && !expired ? (
          <p className="notice good">Your answer is ready. Release the payment to read it.</p>
        ) : open && !expired ? (
          <p className="small muted">Waiting for an answer. {plural(days(d.expiresAt, now), "day")} left, then your money comes back.</p>
        ) : null
      )}

      {d.side === "seller" && d.about.kind === "ask" && open && !expired && (
        <div className="stack" style={{ gap: 6 }}>
          <label className="sr-only" htmlFor={`answer-${d.id}`}>Your answer</label>
          <textarea id={`answer-${d.id}`} className="textarea" rows={3} maxLength={8000} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Write your answer. They see it when they release the payment." />
          <label className="btn small dashed" style={{ alignSelf: "flex-start" }}>
            {busy === "upload" ? "Uploading…" : fileName ? `Attached: ${fileName} (replace)` : "Attach a file (optional)"}
            <input type="file" className="sr-only" disabled={busy !== null} onChange={(e) => { const f = e.target.files?.[0]; if (f) void attach(f); e.target.value = ""; }} />
          </label>
          <div className="row wrap">
            <button type="button" className="btn small primary" disabled={busy !== null || answer.trim().length === 0} onClick={sendAnswer}>{busy === "answer" ? "Saving…" : d.answered ? "Update answer" : "Send answer"}</button>
            {d.answered && <span className="small muted">Sent. You are paid when they open it.</span>}
          </div>
        </div>
      )}

      {open && (
        <div className="row wrap">
          {d.side === "buyer" && !expired && btn("release", d.about.kind === "ask" ? (d.answered ? `Release ${formatUsd(d.cents)} and read it` : "Release payment now") : "Release payment now", d.answered ? "primary" : "")}
          {d.side === "buyer" && !expired && now < d.cancelBy && btn("cancel", "Cancel and get my money back")}
          {d.side === "buyer" && expired && btn("expire", "Take my money back", "primary")}
          {d.side === "seller" && d.releaseAt > 0 && now >= d.releaseAt && !expired && btn("claim", `Collect ${formatUsd(d.cents)}`, "primary")}
          {d.side === "seller" && btn("refund", d.about.kind === "ask" ? "Decline and refund" : "Refund the buyer")}
        </div>
      )}
      {open && d.side === "seller" && d.releaseAt > 0 && now < d.releaseAt && <p className="small muted">You can collect from <LocalTime iso={new Date(d.releaseAt * 1000).toISOString()} />.</p>}
      {open && d.side === "seller" && d.releaseAt > 0 && now >= d.releaseAt && !expired && <p className="small muted">This is yours now and is sent to you by itself within a few minutes. You can also collect it here, any time before <LocalTime iso={new Date(d.expiresAt * 1000).toISOString()} />.</p>}
      {open && d.side === "seller" && expired && <p className="small muted">The time to collect has passed. The buyer can release it to you or take it back.</p>}
      {d.receiptId && <Link href={`/r/${d.receiptId}`} className="small strong">Receipt No. {d.receiptId}</Link>}
      {error && <p role="alert" className="notice bad">{error}</p>}
    </article>
  );
}

function Deals({ account }: { account: Account }) {
  const opened = useSearchParams().get("opened") === "1";
  const [data, setData] = useState<{ buying: Deal[]; selling: Deal[] } | null>(null);
  const [tab, setTab] = useState<"buying" | "selling" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api<{ buying: Deal[]; selling: Deal[] }>("/api/deals").then(setData).catch((e: Error) => setError(e.message)), []);
  useEffect(() => {
    void load();
    const t = setInterval(load, 6000);
    return () => clearInterval(t);
  }, [load]);
  const which = tab ?? (data && data.buying.length === 0 && data.selling.length > 0 ? "selling" : "buying");
  const list = data?.[which] ?? [];

  return (
    <>
      <ScreenHeader back="/app/money" jp="あずかり" title="Your deals" />
      {opened && <p className="notice good" role="status">Paid into escrow. The money is held until the terms you saw are met.</p>}
      <div role="tablist" aria-label="Which deals" className="row" style={{ height: 48, borderRadius: 999, background: "var(--surface)", border: "var(--line)", padding: 3, gap: 3 }}>
        {(["buying", "selling"] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={which === t} onClick={() => setTab(t)} className="display grow" style={{ height: "100%", borderRadius: 999, border: which === t ? "var(--line-thin)" : "2px solid transparent", background: which === t ? "var(--pink)" : "transparent", color: which === t ? "var(--on-pastel)" : "var(--text)", fontSize: 14 }}>
            {t === "buying" ? `I paid (${data?.buying.length ?? 0})` : `Paid to me (${data?.selling.length ?? 0})`}
          </button>
        ))}
      </div>
      {error && <p className="notice bad" role="alert">{error}</p>}
      <div className="stack grow" aria-busy={data === null}>
        {data && list.length === 0 && <p className="notice center">Nothing here. Bookings and paid questions wait here until they are settled.</p>}
        {list.map((d) => <Card key={`${d.id}-${d.state}-${d.answered}`} d={d} account={account} onChange={load} />)}
      </div>
      <p className="small muted center">Escrow has no referee. The times shown on each deal decide who can move the money.</p>
    </>
  );
}

export default function DealsPage() {
  return (
    <Suspense>
      <AppShell tabs={false}>{(a) => <Deals account={a} />}</AppShell>
    </Suspense>
  );
}
