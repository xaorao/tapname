"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { type Address, encodeFunctionData } from "viem";
import { streamsAbi } from "@/lib/abi";
import { api, type Account } from "@/lib/account";
import { approveWords } from "@/lib/words";
import { publicClient } from "@/lib/chain";
import { ADDR } from "@/lib/config";
import { type Price, centsToWei, formatQie, formatUsd, getPrice, weiToCents } from "@/lib/price";
import { SendError, sendCalls } from "@/lib/send";
import { MAX_SECONDS, UNITS, type Unit, earnedAt, lengthText } from "@/lib/streams";
import { ScreenHeader } from "./AppShell";

type Stream = { id: number; side: "sending" | "receiving"; other: string; otherSlug: string | null; total: string; paid: string; startAt: number; endAt: number; stopped: boolean };
type Found = { payee: Address; label: string } | { problem: string } | null;

const ZERO32 = `0x${"0".repeat(64)}` as const;

/** One stream: who, how much has been earned so far (growing as you watch), and the one thing you can do with it. */
function StreamRow({ s, price, now, busy, onClaim, onStop }: { s: Stream; price: Price | null; now: number; busy: boolean; onClaim: () => void; onStop: () => void }) {
  const total = BigInt(s.total);
  const paid = BigInt(s.paid);
  const earned = s.stopped ? total : earnedAt(total, s.startAt, s.endAt, now);
  const over = s.stopped || now >= s.endAt;
  const waiting = earned > paid ? earned - paid : 0n;
  const pct = total > 0n ? Number((earned * 1000n) / total) / 10 : 100;
  const usd = (wei: bigint) => (price ? ` (about ${formatUsd(weiToCents(wei, price))})` : "");
  return (
    <article className="card flat stack" style={{ borderRadius: 20, gap: 6 }} data-testid="stream" data-side={s.side} data-over={over}>
      <div className="row between">
        <span className="strong" style={{ fontSize: 15, overflowWrap: "anywhere" }}>{s.side === "sending" ? `To ${s.other}` : `From ${s.other}`}</span>
        <span className={`pill ${s.stopped ? "bg-butter" : over ? "bg-mint" : "bg-pink-soft"}`}>{s.stopped ? "stopped" : over ? "finished" : "flowing"}</span>
      </div>
      <div role="progressbar" aria-valuenow={Math.floor(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Earned so far" style={{ height: 14, borderRadius: 999, background: "#fff", border: "var(--line-thin)", overflow: "hidden" }}>
        <div style={{ width: `${s.stopped ? 100 : pct}%`, height: "100%", background: "var(--mint)" }} />
      </div>
      <span className="small strong" data-testid="earned">
        {formatQie(earned, 4)} of {formatQie(total, 2)} QIE earned{usd(total)}
      </span>
      <span className="small muted" style={{ fontSize: 12 }}>
        {formatQie(paid, 4)} QIE paid out{waiting > 0n ? ` · ${formatQie(waiting, 4)} QIE ready to take` : ""}
        {s.stopped ? " · the rest went back to the sender" : over ? "" : ` · over ${lengthText(s.endAt - s.startAt)}`}
      </span>
      <div className="row wrap">
        {s.side === "receiving" && waiting > 0n && <button type="button" className="btn small primary" disabled={busy} onClick={onClaim}>Take what is earned</button>}
        {s.side === "sending" && !over && <button type="button" className="btn small" disabled={busy} onClick={onStop} aria-label={`Stop the stream to ${s.other}`}>Stop and take back the rest</button>}
      </div>
    </article>
  );
}

/** Pay someone over time: open a stream, watch the ones you send and receive, take earnings, or stop one. */
export function StreamPay({ account }: { account: Account }) {
  const words = approveWords(account);
  const [to, setTo] = useState("");
  const [found, setFound] = useState<Found>(null);
  const [amount, setAmount] = useState("");
  const [length, setLength] = useState("30");
  const [unit, setUnit] = useState<Unit>("days");
  const [price, setPrice] = useState<Price | null>(null);
  const [balance, setBalance] = useState<bigint | null>(null);
  const [streams, setStreams] = useState<Stream[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now() / 1000);

  const load = useCallback(() => {
    void api<{ streams: Stream[] }>("/api/streams").then((r) => setStreams(r.streams)).catch(() => setStreams([]));
    void publicClient.getBalance({ address: account.wallet }).then(setBalance).catch(() => undefined);
  }, [account.wallet]);
  useEffect(() => {
    getPrice().then(setPrice).catch(() => undefined);
    load();
    const tick = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(tick);
  }, [load]);
  // While something is flowing, read the chain again now and then so paid-out figures stay true.
  const anyFlowing = !!streams?.some((s) => !s.stopped && (now < s.endAt + 30 || BigInt(s.paid) < BigInt(s.total)));
  useEffect(() => {
    if (!anyFlowing) return;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [anyFlowing, load]);

  useEffect(() => {
    const q = to.trim();
    if (!q) return setFound(null);
    const t = setTimeout(async () => {
      try {
        const r = await api<{ kind: "name" | "address" | "unknown"; payee?: Address; label?: string | null }>(`/api/resolve?to=${encodeURIComponent(q)}`);
        if (r.kind === "unknown" || !r.payee) setFound({ problem: `Nobody is called ${q}.` });
        else if (r.payee.toLowerCase() === account.wallet.toLowerCase()) setFound({ problem: "That is you." });
        else setFound({ payee: r.payee, label: r.label || q });
      } catch (e) {
        setFound({ problem: (e as Error).message });
      }
    }, 300);
    return () => clearTimeout(t);
  }, [to, account.wallet]);

  const cents = Math.round(Number(amount || "0") * 100);
  const seconds = Math.round(Number(length || "0") * UNITS[unit]);
  const wei = price && cents > 0 ? centsToWei(cents, price) : 0n;
  const tooMuch = balance !== null && wei > balance;
  const lengthOk = seconds >= 60 && seconds <= MAX_SECONDS;
  const ready = !!found && "payee" in found && cents >= 50 && cents <= 50_000 && lengthOk && !!price && !tooMuch;

  async function run(label: string, ok: string, fn: () => Promise<unknown>) {
    setBusy(label);
    setError(null);
    setDone(null);
    try {
      await fn();
      setDone(ok);
      load();
    } catch (e) {
      setError(e instanceof SendError || e instanceof Error ? e.message : "Something went wrong. No money moved.");
    } finally {
      setBusy(null);
    }
  }

  const open = () =>
    run(words.look, "The stream has started.", async () => {
      if (!found || !("payee" in found)) return;
      // The start is left to the chain ("now"), so nothing depends on this device's clock.
      const end = Number((await publicClient.getBlock()).timestamp) + seconds + 15;
      await sendCalls(account, [{ target: ADDR.streams, value: wei, data: encodeFunctionData({ abi: streamsAbi, functionName: "open", args: [found.payee, 0, end, ZERO32] }) }]);
      setTo("");
      setAmount("");
    });
  const call = (fn: "claim" | "stop", id: number, ok: string) =>
    run(words.look, ok, () => sendCalls(account, [{ target: ADDR.streams, value: 0n, data: encodeFunctionData({ abi: streamsAbi, functionName: fn, args: [BigInt(id)] }) }]));

  return (
    <>
      <ScreenHeader back="/send" jp="すこしずつ" title="Pay over time" />
      <p className="small muted">The whole amount is set aside now and reaches them evenly, second by second. They can take what is earned at any time. You can stop it and get the rest back.</p>

      <section className="card stack" style={{ borderRadius: 22, gap: 8 }} aria-label="Start a stream">
        <label className="stack" style={{ gap: 4 }}>
          <span className="label">Pay to</span>
          <input className="input" value={to} onChange={(e) => setTo(e.target.value)} placeholder="name.qie, a page name, or 0x address" autoComplete="off" autoCapitalize="none" spellCheck={false} disabled={!!busy} />
        </label>
        {found && ("problem" in found ? <p className="small" role="status">{found.problem}</p> : <p className="small strong" role="status" data-testid="stream-to">{found.label} · {found.payee.slice(0, 6)}…{found.payee.slice(-4)}</p>)}
        <div className="row" style={{ alignItems: "flex-end" }}>
          <label className="stack" style={{ gap: 4, width: 110 }}>
            <span className="label">Dollars in all</span>
            <input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} disabled={!!busy} />
          </label>
          <label className="stack" style={{ gap: 4, width: 84 }}>
            <span className="label">Over</span>
            <input className="input" inputMode="numeric" aria-label="Length" value={length} onChange={(e) => setLength(e.target.value.replace(/\D/g, "").slice(0, 4))} disabled={!!busy} />
          </label>
          <label className="stack grow" style={{ gap: 4 }}>
            <span className="label">Unit</span>
            <select className="input" aria-label="Unit of time" value={unit} onChange={(e) => setUnit(e.target.value as Unit)} disabled={!!busy}>
              <option value="minutes">minutes</option>
              <option value="hours">hours</option>
              <option value="days">days</option>
            </select>
          </label>
        </div>
        {cents > 0 && (cents < 50 || cents > 50_000) && <p className="small" role="status">The amount must be from $0.50 to $500, the same as any payment.</p>}
        {length !== "" && !lengthOk && <p className="small" role="status">The length must be from 1 minute to 366 days.</p>}
        {tooMuch && <p className="notice warn">That is more than is in your pocket. <Link href="/add-money?back=/send/stream" className="strong">Add money</Link>.</p>}
        {ready && price && <p className="small muted">{formatQie(wei)} QIE now, about {formatUsd(Math.round((cents * 86_400) / seconds))} a day to them. We take 1% of what they are paid; anything you take back is whole.</p>}
        <button type="button" className="btn primary big block" disabled={!ready || !!busy} onClick={open}>{busy ?? (ready ? `${words.act} start ${formatUsd(cents)} over ${lengthText(seconds)}` : "Start the stream")}</button>
      </section>

      {error && <p role="alert" className="notice bad">{error}</p>}
      {done && <p role="status" className="notice good">{done}</p>}

      <section className="stack" style={{ gap: 8 }} aria-label="Your streams">
        <h2 className="label">Your streams</h2>
        {streams?.length === 0 && <p className="small muted">None yet.</p>}
        {streams?.map((s) => (
          <StreamRow key={s.id} s={s} price={price} now={now} busy={!!busy} onClaim={() => call("claim", s.id, "Taken. It is in your pocket.")} onStop={() => call("stop", s.id, "Stopped. The rest is back in your pocket.")} />
        ))}
      </section>
    </>
  );
}
