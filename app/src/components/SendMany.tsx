"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { type Address, encodeFunctionData, zeroAddress } from "viem";
import { checkoutAbi } from "@/lib/abi";
import { api, type Account } from "@/lib/account";
import { approveWords } from "@/lib/words";
import { publicClient } from "@/lib/chain";
import { ADDR } from "@/lib/config";
import { parseLines } from "@/lib/payouts";
import { type Price, centsToWei, formatQie, formatUsd, getPrice } from "@/lib/price";
import { SendError, sendCalls } from "@/lib/send";
import { ScreenHeader } from "./AppShell";

const ZERO32 = `0x${"0".repeat(64)}` as const;
/** How many payments one approval may carry. The relayer refuses more, to bound what one approval can do. */
const PER_APPROVAL = 4;
const MAX_ROWS = 12;

type Row = { line: string; cents: number; payee?: Address; qieName?: string | null; label?: string; problem?: string; receiptId?: number };

/** Pay several people at once: one list, one total, and one approval for every four payments. */
export function SendMany({ account }: { account: Account }) {
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [price, setPrice] = useState<Price | null>(null);
  const [balance, setBalance] = useState<bigint | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    getPrice().then(setPrice).catch(() => undefined);
    publicClient.getBalance({ address: account.wallet }).then(setBalance).catch(() => undefined);
  }, [account.wallet]);

  async function check() {
    setBusy("Checking the names…");
    setError(null);
    setDone(false);
    const parsed = parseLines(text);
    if (parsed.length > MAX_ROWS) {
      setError(`That is ${parsed.length} lines. Pay up to ${MAX_ROWS} at a time.`);
      setBusy(null);
      return;
    }
    const out: Row[] = [];
    for (const p of parsed) {
      if (p.problem) {
        out.push({ line: p.line, cents: p.cents, problem: p.problem });
        continue;
      }
      try {
        const r = await api<{ kind: "name" | "address" | "unknown"; payee?: Address; qieName?: string | null; label?: string | null }>(`/api/resolve?to=${encodeURIComponent(p.who)}`);
        if (r.kind === "unknown" || !r.payee) out.push({ line: p.line, cents: p.cents, problem: `Nobody is called ${p.who}.` });
        else if (r.payee.toLowerCase() === account.wallet.toLowerCase()) out.push({ line: p.line, cents: p.cents, problem: "That is you." });
        else out.push({ line: p.line, cents: p.cents, payee: r.payee, qieName: r.qieName ?? null, label: r.label || p.who });
      } catch (e) {
        out.push({ line: p.line, cents: p.cents, problem: (e as Error).message });
      }
    }
    setRows(out);
    setBusy(null);
  }

  const good = rows?.filter((r) => r.payee && !r.problem) ?? [];
  const bad = rows?.filter((r) => r.problem) ?? [];
  const total = good.reduce((n, r) => n + r.cents, 0);
  const totalWei = price ? good.reduce((n, r) => n + centsToWei(r.cents, price), 0n) : 0n;
  const tooMuch = balance !== null && totalWei > balance;
  const words = approveWords(account);
  // A wallet confirms one payment at a time, so each line is marked paid the moment it lands and a stop part-way
  // never leaves a paid line looking unpaid.
  const per = words.wallet ? 1 : PER_APPROVAL;
  const approvals = Math.ceil(good.length / per);

  async function pay() {
    if (!price || !rows) return;
    setError(null);
    const todo = good.filter((r) => !r.receiptId);
    try {
      for (let i = 0; i < todo.length; i += per) {
        const chunk = todo.slice(i, i + per);
        setBusy(todo.length > per ? `Approval ${Math.floor(i / per) + 1} of ${Math.ceil(todo.length / per)}: ${words.wallet ? "confirm in your wallet" : "look at your phone"}` : words.look);
        const result = await sendCalls(
          account,
          chunk.map((r) => ({
            target: ADDR.checkout,
            value: centsToWei(r.cents, price),
            data: encodeFunctionData({ abi: checkoutAbi, functionName: "payNative", args: [{ name: r.qieName ?? "", payee: r.payee!, ref: ZERO32, memoHash: ZERO32, affiliate: zeroAddress }] }),
          })),
        );
        chunk.forEach((r, k) => (r.receiptId = Number(result.receiptIds[k])));
        setRows([...rows]);
      }
      setDone(true);
    } catch (e) {
      // Whatever was approved before the failure has been paid and keeps its receipt; the rest was not sent.
      setError(`${e instanceof SendError || e instanceof Error ? e.message : "Something went wrong."} ${todo.some((r) => r.receiptId) ? "The payments marked paid went through. The others did not." : "No money moved."}`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <ScreenHeader back="/send" jp="まとめて" title="Pay several people" />
      <label className="stack" style={{ gap: 4 }}>
        <span className="label">One person per line: a name, then dollars</span>
        <textarea className="textarea mono" rows={5} value={text} disabled={!!busy} placeholder={"mochi 5\nanish.qie 12.50"} autoCapitalize="none" spellCheck={false} onChange={(e) => { setText(e.target.value); setRows(null); setDone(false); }} />
      </label>
      {!rows && <button type="button" className="btn primary block" disabled={!!busy || text.trim().length === 0} onClick={check}>{busy ?? "Check the list"}</button>}
      {error && <p role="alert" className="notice bad">{error}</p>}

      {rows && (
        <section className="card stack" style={{ borderRadius: 22, gap: 8 }} aria-label="Payments to make">
          {rows.map((r, i) => (
            <div key={i} className="row between" data-testid="payout" data-state={r.problem ? "bad" : r.receiptId ? "paid" : "ready"}>
              <span className="stack" style={{ gap: 0, minWidth: 0 }}>
                <span className="small strong" style={{ overflowWrap: "anywhere" }}>{r.label ?? r.line}</span>
                <span className="small muted" style={{ fontSize: 12, overflowWrap: "anywhere" }}>{r.problem ?? `${r.payee!.slice(0, 6)}…${r.payee!.slice(-4)}`}</span>
              </span>
              {r.receiptId ? <Link href={`/r/${r.receiptId}`} className="pill bg-mint" style={{ textDecoration: "none" }}>paid · No. {r.receiptId}</Link> : !r.problem && <span className="small strong">{formatUsd(r.cents)}</span>}
            </div>
          ))}
          {good.length > 0 && !done && (
            <div className="row between" style={{ borderTop: "2.5px dashed color-mix(in srgb, var(--text) 25%, transparent)", paddingTop: 8 }}>
              <span className="strong">Total for {good.length}</span>
              <span className="stack" style={{ gap: 0, alignItems: "flex-end" }}>
                <span className="display" style={{ fontSize: 18 }} data-testid="total">{formatUsd(total)}</span>
                {price && <span className="small muted" style={{ fontSize: 12 }}>{formatQie(totalWei)} QIE</span>}
              </span>
            </div>
          )}
        </section>
      )}

      {rows && !done && (
        <>
          {bad.length > 0 && <p className="notice warn">Fix the {bad.length === 1 ? "line" : "lines"} marked above, or pay only the others.</p>}
          {tooMuch && <p className="notice warn">You do not have enough for all of these. <Link href="/add-money?back=/send/many" className="strong">Add money</Link>.</p>}
          {good.length > 0 && (
            <button type="button" className="btn primary big block" disabled={!!busy || !price || tooMuch} onClick={pay}>
              {busy ?? `${words.act} pay ${good.length === 1 ? "1 person" : `${good.length} people`} ${formatUsd(total)}`}
            </button>
          )}
          {approvals > 1 && !busy && <p className="small muted center">{words.wallet ? `Your wallet will ask ${approvals} times, once for each person.` : `You will approve ${approvals} times: four payments each.`}</p>}
          <p className="small muted center">Each person is paid directly and gets their own receipt.</p>
        </>
      )}
      {done && <p role="status" className="notice good">All paid. Each line above links to its receipt.</p>}
    </>
  );
}
