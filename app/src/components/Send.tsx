"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { type Address, type Hex, encodeFunctionData, zeroAddress } from "viem";
import { checkoutAbi, erc20Abi } from "@/lib/abi";
import { api } from "@/lib/account";
import { publicClient } from "@/lib/chain";
import { ADDR, CHECKOUT } from "@/lib/config";
import { type SavedLink, collectAllowance, forgetLink, linkUrl, newGiftLink, saveLink, savedLinks, sweep, waitingAt } from "@/lib/giftlink";
import { shortAddress } from "@/lib/format";
import { newSalt, noteHash } from "@/lib/note";
import { type Price, centsToWei, formatQie, formatUsd, getPrice, weiToCents } from "@/lib/price";
import { SendError, sendCalls } from "@/lib/send";
import type { Account } from "@/lib/account";
import { approveWords } from "@/lib/words";
import { CopyButton } from "./CopyButton";
import { Icon } from "./Icon";

const ZERO32 = ("0x" + "00".repeat(32)) as Hex;
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "del"] as const;

type Asked = { id: string; cents: number; note: string; status: "open" | "paid" | "cancelled" | "declined"; receiptId: number | null };

type Target =
  | { state: "empty" | "looking" | "unknown" }
  | { state: "name"; payee: Address; slug: string; qieName: string | null; label: string }
  | { state: "address"; payee: Address; slug: string | null };

/** Pay a name, send to an address, or make a request link. One keypad for all three. */
export function Send({ account }: { account: Account }) {
  const words = approveWords(account);
  const router = useRouter();
  const [mode, setMode] = useState<"pay" | "ask" | "link">("pay");
  const [made, setMade] = useState<string | null>(null);
  const [links, setLinks] = useState<(SavedLink & { waiting: bigint })[]>([]);
  const [linkBusy, setLinkBusy] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [requests, setRequests] = useState<Asked[]>([]);
  const [asking, setAsking] = useState(false);
  const [to, setTo] = useState("");
  const [target, setTarget] = useState<Target>({ state: "empty" });
  const [amount, setAmount] = useState("");
  // "Send everything": the whole balance to the wei, so nothing is left behind. Only where we pay the gas.
  const [all, setAll] = useState(false);
  const [note, setNote] = useState("");
  const [price, setPrice] = useState<Price | null>(null);
  const [balance, setBalance] = useState<bigint | null>(null);
  // dollars held as QUSDC (6 decimals), and whether this payment is made in them
  const [dollarsHeld, setDollarsHeld] = useState<bigint | null>(null);
  const [token, setToken] = useState<"qie" | "qusdc">("qie");
  const [stage, setStage] = useState<"idle" | "approve" | "sending">("idle");
  const [error, setError] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
    getPrice().then(setPrice).catch(() => undefined);
    publicClient.getBalance({ address: account.wallet }).then(setBalance).catch(() => undefined);
    publicClient.readContract({ address: ADDR.qusdc, abi: erc20Abi, functionName: "balanceOf", args: [account.wallet] }).then(setDollarsHeld).catch(() => undefined);
  }, [account.wallet]);

  // Money links made on this device that nobody has collected yet.
  const loadLinks = async () => {
    const all = await Promise.all(savedLinks().map(async (l) => ({ ...l, waiting: await waitingAt(l.address).catch(() => 0n) })));
    setLinks(all.filter((l) => l.waiting > 0n));
  };
  const loadRequests = () => api<{ requests: Asked[] }>("/api/requests").then((r) => setRequests(r.requests)).catch(() => undefined);
  useEffect(() => {
    if (mode === "link") void loadLinks();
    if (mode === "ask") void loadRequests();
    if (mode === "pay") api<{ people: string[] }>("/api/recent").then((r) => setRecent(r.people)).catch(() => undefined);
  }, [mode]);

  async function ask() {
    setAsking(true);
    setError(null);
    try {
      await api("/api/requests", { method: "POST", body: JSON.stringify({ cents, note: note.trim() }) });
      setAmount("");
      setNote("");
      await loadRequests();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setAsking(false);
    }
  }

  async function cancelAsk(id: string) {
    setError(null);
    try {
      await api(`/api/requests?id=${id}`, { method: "DELETE" });
      await loadRequests();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function makeLink() {
    setError(null);
    setMade(null);
    try {
      const l = newGiftLink();
      saveLink(l); // saved first: if anything fails after the money moves, the sender can still take it back
      // the link's own network fee is added on top, so the receiver gets the whole amount
      await sendCalls(account, [{ target: l.address, value: wei + (await collectAllowance()), data: "0x" }], setStage);
      setStage("idle");
      setMade(linkUrl(window.location.origin, l));
      setAmount("");
      void loadLinks();
      publicClient.getBalance({ address: account.wallet }).then(setBalance).catch(() => undefined);
    } catch (e) {
      setStage("idle");
      void loadLinks();
      setError(e instanceof Error ? e.message : "Something went wrong. No money moved.");
    }
  }

  async function takeBack(l: SavedLink) {
    setLinkBusy(l.address);
    setError(null);
    try {
      await sweep(l, account.wallet);
      forgetLink(l.address);
      await loadLinks();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLinkBusy(null);
    }
  }

  useEffect(() => {
    const q = to.trim();
    if (!q) return setTarget({ state: "empty" });
    setTarget({ state: "looking" });
    const t = setTimeout(async () => {
      try {
        const r = await api<{ kind: "name" | "address" | "unknown"; payee?: Address; slug?: string | null; qieName?: string | null; label?: string }>(`/api/resolve?to=${encodeURIComponent(q)}`);
        if (r.kind === "name") setTarget({ state: "name", payee: r.payee!, slug: r.slug!, qieName: r.qieName ?? null, label: r.label! });
        else if (r.kind === "address") setTarget({ state: "address", payee: r.payee!, slug: r.slug ?? null });
        else setTarget({ state: "unknown" });
      } catch {
        setTarget({ state: "unknown" });
      }
    }, 350);
    return () => clearTimeout(t);
  }, [to]);

  const press = (k: (typeof KEYS)[number]) => {
    setAll(false);
    setAmount((a) => {
      if (k === "del") return a.slice(0, -1);
      if (k === ".") return a.includes(".") ? a : (a || "0") + ".";
      const [, frac] = a.split(".");
      if (frac !== undefined && frac.length >= 2) return a;
      if (a.length >= 7) return a;
      return a === "0" ? k : a + k;
    });
  };

  // Paying in dollars: only for a payment (not a link or a request), and only with dollars to pay from.
  const holdsDollars = (dollarsHeld ?? 0n) > 0n;
  const useDollars = mode === "pay" && token === "qusdc" && holdsDollars;
  // In QIE, everything can go only where we pay the gas; in dollars, the gas is paid in QIE and the dollars all go.
  const canSendAll = useDollars ? holdsDollars : account.kind !== "wallet" && balance !== null && balance > 0n;
  const sendingAll = all && canSendAll;
  const dollarText = (u: bigint) => "$" + (Number(u) / 1e6).toFixed(u % 10_000n === 0n ? 2 : 3);
  const cents = sendingAll ? (useDollars ? Number(dollarsHeld! / 10_000n) : price ? weiToCents(balance!, price) : 0) : Math.round(Number(amount || "0") * 100);
  const units = useDollars ? (sendingAll ? dollarsHeld! : BigInt(cents) * 10_000n) : 0n;
  const wei = useDollars ? 0n : sendingAll ? balance! : price && cents > 0 ? centsToWei(cents, price) : 0n;
  const shown = sendingAll ? (useDollars ? dollarText(units) : price ? formatUsd(cents) : "$0") : `$${amount || "0"}`;
  // on a button the amount is money, not keystrokes: "$0.50", not "$0.5"; whole dollars stay short
  const onButton = sendingAll ? shown : formatUsd(cents).replace(/\.00$/, "");
  const busy = stage !== "idle";
  const isPay = mode === "pay";
  const viaCheckout = target.state === "name";
  const tooMuch = useDollars ? units > dollarsHeld! : balance !== null && wei > balance;
  const canPay = isPay && (target.state === "name" || target.state === "address") && (cents >= 1 || (sendingAll && (useDollars ? units > 0n : wei > 0n))) && !!price && !tooMuch && !busy;

  async function pay() {
    if (target.state !== "name" && target.state !== "address") return;
    setError(null);
    try {
      let calls: { target: Address; value: bigint; data: Hex }[];
      if (target.state === "name") {
        let memoHash = ZERO32;
        const body = note.trim();
        if (body) {
          const salt = newSalt();
          memoHash = noteHash(salt, body);
          await api("/api/notes", { method: "POST", body: JSON.stringify({ memoHash, salt, body }) });
        }
        const args = { name: target.qieName ?? "", payee: target.payee, ref: ZERO32, memoHash, affiliate: zeroAddress };
        calls = useDollars
          ? [
              // one approval for exactly what is paid; the checkout takes it, pays the owner and keeps nothing
              { target: ADDR.qusdc, value: 0n, data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [ADDR.checkout, units] }) },
              { target: ADDR.checkout, value: 0n, data: encodeFunctionData({ abi: checkoutAbi, functionName: "payQusdc", args: [args, units] }) },
            ]
          : [{ target: ADDR.checkout, value: wei, data: encodeFunctionData({ abi: checkoutAbi, functionName: "payNative", args: [args] }) }];
      } else {
        calls = useDollars
          ? [{ target: ADDR.qusdc, value: 0n, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [target.payee, units] }) }]
          : [{ target: target.payee, value: wei, data: "0x" as Hex }];
      }
      const r = await sendCalls(account, calls, setStage);
      router.push(r.receiptIds[0] ? `/r/${r.receiptIds[0]}?new=1` : "/app/money");
    } catch (e) {
      setStage("idle");
      setError(e instanceof SendError || e instanceof Error ? e.message : "Something went wrong. No money moved.");
    }
  }

  return (
    <>
      <div className="row">
        <Link href="/app/money" className="round-btn" aria-label="Back"><Icon name="back" stroke={3} /></Link>
        <div role="group" aria-label="Pay, request or make a link" className="grow" style={{ height: 48, borderRadius: 999, background: "var(--surface)", border: "var(--line)", display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", padding: 3, gap: 3 }}>
          {(["pay", "ask", "link"] as const).map((m) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className="display" style={{ borderRadius: 999, border: mode === m ? "var(--line-thin)" : "2px solid transparent", background: mode === m ? (m === "pay" ? "var(--pink)" : m === "ask" ? "var(--mint)" : "var(--butter)") : "transparent", color: mode === m ? "var(--on-pastel)" : "var(--text)", fontSize: 14.5 }}>
              {m === "pay" ? "Pay" : m === "ask" ? "Request" : "Link"}
            </button>
          ))}
        </div>
      </div>

      {isPay && (
        <div className="stack" style={{ gap: 6 }}>
          <label className="label" htmlFor="to">Pay to</label>
          <div className="field">
            <input id="to" value={to} onChange={(e) => setTo(e.target.value)} placeholder="name.qie, a page name, or 0x address" autoComplete="off" autoCapitalize="none" spellCheck={false} style={{ fontWeight: 900 }} />
            {target.state === "looking" && <span className="spinner" aria-hidden="true" />}
            {(target.state === "name" || target.state === "address") && <span className="pill bg-mint">found</span>}
          </div>
          {target.state === "empty" && <Link href="/send/many" className="small strong" style={{ alignSelf: "center", minHeight: 32, display: "inline-flex", alignItems: "center" }}>Pay several people at once</Link>}
          {target.state === "empty" && <Link href="/send/stream" className="small strong" style={{ alignSelf: "center", minHeight: 32, display: "inline-flex", alignItems: "center" }}>Pay someone over time</Link>}
          {recent.length > 0 && target.state === "empty" && (
            <div className="row wrap" style={{ gap: 6 }} aria-label="People you paid before">
              {recent.map((r) => (
                <button key={r} type="button" className="pill bg-lavender" style={{ minHeight: 32 }} onClick={() => setTo(r)}>{r}</button>
              ))}
            </div>
          )}
          <p className="small" aria-live="polite" style={{ minHeight: 18 }} data-testid="target">
            {target.state === "unknown" && "Nobody found with that name."}
            {target.state === "name" && (target.qieName ? `${target.qieName}.qie, a real name on the QIE chain` : `${target.label}, a page here`)}
            {target.state === "address" && `A plain address${target.slug ? ` (${target.slug})` : ""}: sent directly, with no fee and no receipt`}
          </p>
        </div>
      )}

      <div className="stack center" style={{ alignItems: "center", gap: 2 }}>
        <span className="display" style={{ fontSize: 54, lineHeight: 1.1 }} aria-live="polite" data-testid="amount">{shown}</span>
        <span className="small muted" data-testid="amount-note" data-wei={wei.toString()}>
          {mode === "link"
            ? wei > 0n ? `${formatQie(wei)} QIE goes into the link` : "Send money to someone who has no account yet"
            : !isPay
            ? "They get a link and pay with one tap"
            : useDollars && units > 0n
              ? `${dollarText(units)} in QUSDC${viaCheckout ? ` · they get ${dollarText(units - (units * BigInt(CHECKOUT.feeBps)) / 10_000n)} after the 1% fee` : ""}`
              : useDollars
                ? `You have ${dollarText(dollarsHeld!)} in dollars`
                : wei > 0n
                  ? `${formatQie(wei)} QIE${viaCheckout ? ` · they get ${formatUsd(weiToCents(wei - (wei * BigInt(CHECKOUT.feeBps)) / 10_000n, price!))} after the 1% fee` : ""}`
                  : balance !== null && price
                    ? `You have ${formatUsd(weiToCents(balance, price))}`
                    : " "}
        </span>
        {isPay && holdsDollars && (
          <div className="row" role="radiogroup" aria-label="Pay with" style={{ gap: 6 }}>
            <button type="button" role="radio" aria-checked={!useDollars} className={`btn small ${!useDollars ? "primary" : ""}`} onClick={() => { setToken("qie"); setAll(false); }} disabled={busy}>QIE</button>
            <button type="button" role="radio" aria-checked={useDollars} className={`btn small ${useDollars ? "primary" : ""}`} onClick={() => { setToken("qusdc"); setAll(false); }} disabled={busy} data-testid="send-qusdc">Dollars (QUSDC)</button>
          </div>
        )}
        {isPay && canSendAll && (
          <button type="button" className={`btn small ${sendingAll ? "accent" : ""}`} aria-pressed={sendingAll} onClick={() => { setAll(!sendingAll); setAmount(""); }} disabled={busy}>
            {sendingAll ? "Sending everything" : "Send everything"}
          </button>
        )}
      </div>

      {((isPay && viaCheckout) || mode === "ask") && (
        <input className="input" value={note} maxLength={mode === "ask" ? 140 : 280} onChange={(e) => setNote(e.target.value)} placeholder={mode === "ask" ? "What is it for? (optional)" : "Add a note (optional)"} aria-label="Note" />
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 }}>
        {KEYS.map((k) => (
          <button key={k} type="button" className={`btn ${k === "del" ? "bg-pink-soft" : ""}`} style={{ minHeight: 56, fontSize: 22, boxShadow: "0 4px 0 var(--ink)" }} onClick={() => press(k)} aria-label={k === "del" ? "Delete" : k === "." ? "Decimal point" : k} disabled={busy}>
            {k === "del" ? "←" : k}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="notice bad">{error}</p>}
      {(isPay || mode === "link") && tooMuch && <p className="notice warn">That is more than is in your pocket. <Link href="/add-money?back=/send" className="strong">Add money</Link></p>}

      <div className="stack push">
        {isPay ? (
          <button type="button" className="btn primary big block" disabled={!canPay} onClick={pay}>
            {busy ? <span className="spinner" /> : <Icon name="face" size={24} stroke={2.400} />}
            {stage === "approve" ? (words.wallet ? words.waiting : "Waiting for your face…") : stage === "sending" ? "Sending…" : `${words.act} pay ${onButton}`}
          </button>
        ) : mode === "link" ? (
          <>
            {made && (
              <div className="card bg-butter stack" style={{ borderRadius: 22, gap: 8 }} role="status">
                <span className="strong" style={{ fontSize: 13.5 }}>Your money link is ready. Send it to one person: whoever opens it first can collect.</span>
                <div className="row" style={{ background: "#fff6ec", border: "var(--line-thin)", borderRadius: 14, padding: "4px 4px 4px 12px" }}>
                  <span className="mono grow" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} data-testid="money-link">{made}</span>
                  <CopyButton text={made} />
                </div>
              </div>
            )}
            {links.map((l) => (
              <div key={l.address} className="card flat row between" style={{ borderRadius: 18, padding: "8px 12px" }} data-testid="open-link">
                <span className="small" style={{ fontSize: 13 }}>{formatQie(l.waiting)} QIE waiting, not collected yet</span>
                <button type="button" className="btn small" disabled={linkBusy !== null} onClick={() => takeBack(l)}>{linkBusy === l.address ? "Taking back…" : "Take it back"}</button>
              </div>
            ))}
            <button type="button" className="btn butter big block" disabled={busy || cents < 1 || !price || tooMuch} onClick={makeLink}>
              {busy ? <span className="spinner" /> : <Icon name="link" size={22} />}
              {stage === "approve" ? "Waiting for your face…" : stage === "sending" ? "Making the link…" : `Make a ${onButton} link`}
            </button>
          </>
        ) : (
          <>
            {requests.slice(0, 4).map((r) => {
              const url = `${origin}/q/${r.id}`;
              return (
                <div key={r.id} className={`card flat stack ${r.status === "open" ? "bg-mint" : ""}`} style={{ borderRadius: 18, gap: 6, padding: "10px 12px" }} data-testid="request">
                  <div className="row between">
                    <span className="strong" style={{ fontSize: 13.5, overflowWrap: "anywhere" }}>{formatUsd(r.cents)}{r.note ? ` · ${r.note}` : ""}</span>
                    <span className={`pill ${r.status === "paid" ? "bg-butter" : ""}`}>{r.status === "open" ? "waiting" : r.status}</span>
                  </div>
                  {r.status === "open" && (
                    <div className="row" style={{ gap: 6 }}>
                      <span className="mono grow" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} data-testid="request-link">{url.replace(/^https?:\/\//, "")}</span>
                      <CopyButton text={url} />
                      <button type="button" className="btn small" onClick={() => cancelAsk(r.id)}>Cancel</button>
                    </div>
                  )}
                  {r.status === "paid" && r.receiptId && <Link href={`/r/${r.receiptId}`} className="small strong">See the receipt</Link>}
                </div>
              );
            })}
            <button type="button" className="btn mint big block" disabled={asking || cents < 50 || cents > 50_000} onClick={ask}>
              {asking ? "Making the request…" : cents >= 50 ? `Ask for ${onButton}` : "Type $0.50 or more"}
            </button>
          </>
        )}
        {isPay && target.state === "address" && <p className="small muted center">Sending to {shortAddress(target.payee)}. Check the address: this cannot be undone.</p>}
      </div>
    </>
  );
}
