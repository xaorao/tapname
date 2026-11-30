"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { type Address, type Hex, encodeFunctionData, zeroAddress } from "viem";
import { campaignsAbi, checkoutAbi, erc20Abi, escrowAbi } from "@/lib/abi";
import { api, useAccount } from "@/lib/account";
import { publicClient } from "@/lib/chain";
import { ADDR, CHECKOUT } from "@/lib/config";
import { plural } from "@/lib/format";
import { newSalt, noteHash } from "@/lib/note";
import { inAppBrowser, passkeysSupported } from "@/lib/passkey";
import { approveWords } from "@/lib/words";
import { type Price, centsToWei, formatQie, formatUsd, roundingStep, weiToCents } from "@/lib/price";
import { SendError, sendCalls } from "@/lib/send";
import { Icon } from "./Icon";
import { WalletButton } from "./WalletButton";
import { Mochi } from "./Mochi";

const ZERO32 = ("0x" + "00".repeat(32)) as Hex;

type Props = {
  slug: string;
  qieName: string | null;
  verifiedPerson?: boolean;
  payee: Address;
  displayName: string;
  received: number;
  title: string;
  amounts: number[];
  initialCents: number;
  blockRef: Hex;
  /** Which block of the page is being paid for, kept in links so a detour to add money comes back to it. */
  blockId?: string;
  price: { usdE8: string; source: "feed" | "pool"; feedAge: number } | null;
  /** A line under the title, such as the note on a money request. */
  subtitle?: React.ReactNode;
  /** The amount is set by whoever asked and cannot be changed here. */
  fixedAmount?: boolean;
  /** An extra offered with this purchase, paid for in the same approval with its own receipt. */
  bump?: { title: string; cents: number; ref: Hex };
  /** The account that referred this buyer, passed to the checkout with the payment. */
  affiliate?: Address;
  /** Pledge to an all-or-nothing campaign instead of paying: the campaign's number on the chain and where to return. */
  campaign?: { id: number; back: string; ends: string };
  /** Pay into escrow instead of straight to the person: the three clocks, and the terms in plain words. */
  escrow?: { cancelBy: number; releaseAt: number; expiresAt: number; terms: string[]; /** Several deals opened in one approval, one per step. */ stages?: { ref: Hex; cents: number }[] };
  /** What to call the note box, when the note is something else, such as a question. */
  noteLabel?: string;
  /** The note is required, and only the two people in the deal see it. */
  noteRequired?: boolean;
  /** Only the listed amounts may be chosen. */
  noCustom?: boolean;
  /** What to write on an amount's button instead of the dollar figure alone. */
  amountLabels?: Record<number, string>;
  /** The least that may be paid, for a pay-what-you-want product. */
  minCents?: number;
  /** A product that accepts discount codes: the code is checked for this seller and product. */
  codeFor?: { owner: Address; blockId: string };
  /** A purchase is not a wall post: no note is asked for. */
  hideNote?: boolean;
  /** The page asks to be paid in dollars (QUSDC): QIE is swapped inside the payment, up to the checkout's limit. */
  receiveQusdc?: boolean;
  /** Where to come back to after adding money. Defaults to this person's pay page. */
  returnPath?: string;
  /** Extra query text carried to the receipt page, already encoded, such as where a hosted checkout returns to. */
  afterQuery?: string;
};

type Stage = "idle" | "account" | "checking" | "approve" | "sending";

const STAGE_LABEL: Record<Exclude<Stage, "idle">, string> = {
  account: "Making your key…",
  checking: "Checking your pocket…",
  approve: "Waiting for your face or fingerprint…",
  sending: "Sending. This takes a few seconds…",
};

export function PayForm(p: Props) {
  const router = useRouter();
  const { account, signUp, signIn, signInWallet, returning } = useAccount();
  const words = approveWords(account);
  const price: Price | null = useMemo(
    () => (p.price ? { usdE8: BigInt(p.price.usdE8), source: p.price.source, feedAge: p.price.feedAge } : null),
    [p.price],
  );

  const [cents, setCents] = useState(p.initialCents);
  const [custom, setCustom] = useState(!p.fixedAmount && !p.amounts.includes(p.initialCents));
  const [customText, setCustomText] = useState((p.initialCents / 100).toString());
  const [note, setNote] = useState("");
  const [isPrivate, setPrivate] = useState(false);
  const [anonymous, setAnonymous] = useState(false);
  const [stage, setStage] = useState<Stage>("idle");
  const [error, setError] = useState<string | null>(null);
  const [supported, setSupported] = useState(true);
  const [withBump, setWithBump] = useState(false);
  const [token, setToken] = useState<"qie" | "qusdc">("qie");
  const [myQusdc, setMyQusdc] = useState<bigint | null>(null);
  // undefined while the exchange is asked; null when no swap is wanted or the exchange could not be asked
  const [quotes, setQuotes] = useState<{ fair: bigint; quoted: bigint }[] | null | undefined>(null);
  useEffect(() => {
    if (!account) return setMyQusdc(null);
    publicClient
      .readContract({ address: ADDR.qusdc, abi: erc20Abi, functionName: "balanceOf", args: [account.wallet] })
      .then(setMyQusdc)
      .catch(() => setMyQusdc(null));
  }, [account]);
  const [paidBefore, setPaidBefore] = useState<number | null>(null);
  useEffect(() => {
    if (!account) return setPaidBefore(null);
    fetch(`/api/trust?payee=${p.payee}`).then((r) => r.json()).then((j) => setPaidBefore(typeof j.paidBefore === "number" ? j.paidBefore : null)).catch(() => setPaidBefore(null));
  }, [account, p.payee]);
  const [code, setCode] = useState("");
  const [applied, setApplied] = useState<{ code: string; percent: number; floored: boolean } | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);

  async function applyCode(bind = false): Promise<boolean> {
    if (!p.codeFor) return true;
    const c = bind ? applied?.code : code;
    if (!c) return true;
    const res = await fetch(`/api/codes?owner=${p.codeFor.owner}&block=${p.codeFor.blockId}&code=${encodeURIComponent(c)}${bind ? "&bind=1" : ""}`);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setCodeError(json.error || "That code could not be used.");
      setApplied(null);
      setCents(p.initialCents);
      return false;
    }
    setCodeError(null);
    // the discount stops at the smallest payment there is; say so rather than promise the full percentage
    setApplied({ code: json.code, percent: json.percent, floored: Math.round((p.initialCents * (100 - json.percent)) / 100) < json.cents });
    setCents(json.cents);
    return true;
  }

  const [inApp, setInApp] = useState(false);
  useEffect(() => {
    setSupported(passkeysSupported());
    setInApp(inAppBrowser());
  }, []);

  const mainWei = price ? centsToWei(cents, price) : 0n;
  const bumpWei = price && p.bump && withBump ? centsToWei(p.bump.cents, price) : 0n;
  const wei = mainWei + bumpWei;
  const feeWei = (wei * BigInt(CHECKOUT.feeBps)) / 10_000n;
  // Show the dollar value of the exact QIE amount, so the figures on screen add up to what is signed.
  const totalCents = price ? weiToCents(wei, price) : cents;
  const feeCents = price ? weiToCents(feeWei, price) : 0;
  const least = Math.max(50, p.minCents ?? 50);
  const valid = !!price && cents >= (applied ? 50 : least) && cents <= 50_000;
  const busy = stage !== "idle";
  // ── paying in dollars (QUSDC) ──
  // Only plain payments: held payments and pledges are kept by contracts that hold QIE.
  const plain = !p.campaign && !p.escrow;
  const units = (c: number) => BigInt(c) * 10_000n; // QUSDC has 6 decimals: one cent is 10,000 units
  /** Dollars to the tenth of a cent, so "gets" and the fee add up to what is paid: $0.50 is $0.495 plus $0.005. */
  const usdUnits = (u: bigint) => "$" + (Number(u) / 1e6).toFixed(u % 10_000n === 0n ? 2 : 3);
  const parts = [cents, ...(p.bump && withBump ? [p.bump.cents] : [])];
  const totalUnits = parts.reduce((n, c) => n + units(c), 0n);
  const canQusdc = plain && myQusdc !== null && totalUnits > 0n && myQusdc >= totalUnits;
  const useQusdc = token === "qusdc" && canQusdc;
  const swapWanted = plain && !!p.receiveQusdc && !useQusdc;
  const swapFits = swapWanted && parts.every((c) => units(c) <= CHECKOUT.maxSwapQusdc);
  const partsKey = parts.join(",");
  useEffect(() => {
    if (!swapFits) return setQuotes(null);
    setQuotes(undefined);
    let alive = true;
    const t = setTimeout(() => {
      Promise.all(partsKey.split(",").map((c) => publicClient.readContract({ address: ADDR.checkout, abi: checkoutAbi, functionName: "swapQuote", args: [units(Number(c))] })))
        .then((q) => alive && setQuotes(q.map(([fair, quoted]) => ({ fair, quoted }))))
        .catch(() => alive && setQuotes(null));
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [swapFits, partsKey]);
  // The checkout refuses a swap quoted more than 8% above the price feed; say so here rather than fail there.
  // Until the exchange has answered, nothing can be paid: paying then would quietly go in QIE to a page that asked
  // for dollars.
  const quoting = swapFits && quotes === undefined;
  const swapping = swapFits && !!quotes && quotes.length === parts.length && quotes.every((q) => q.quoted * 10_000n <= q.fair * 10_800n);
  /** What each swap may spend: the quote plus 1% for the price moving before it lands. Unspent QIE comes back. */
  // Rounded up to the step amounts are shown in, so the amount on screen is exactly what is sent and needed.
  const step = price ? roundingStep(price) : 1n;
  const swapValues = swapping ? quotes!.map((q) => { const v = q.quoted + q.quoted / 100n; return ((v + step - 1n) / step) * step; }) : [];
  const swapCostPct = swapping ? Number((quotes!.reduce((n, q) => n + q.quoted, 0n) * 10_000n) / quotes!.reduce((n, q) => n + q.fair, 0n) - 10_000n) / 100 : 0;
  const dollars = useQusdc || swapping;
  const exactCents = parts.reduce((n, c) => n + c, 0);
  const shownTotal = quoting ? "…" : useQusdc ? `${(Number(totalUnits) / 1e6).toFixed(2)} QUSDC` : swapping ? `${formatQie(swapValues.reduce((n, v) => n + v, 0n))} QIE` : `${formatQie(wei)} QIE`;

  /** How many times a wallet will ask: once for each call. A passkey approves them all at once. */
  const calls2 = p.escrow?.stages?.length ?? parts.length + (useQusdc ? 1 : 0);

  const pickCustom = (text: string) => {
    setCustomText(text);
    const v = Math.round(Number(text) * 100);
    setCents(Number.isFinite(v) ? v : 0);
  };

  // Not memoised: it must always see the latest amount, note and discount code.
  const pay = async (how: "new" | "existing" | "wallet" | "fresh") => {
      if (!price || quoting) return;
      setError(null);
      try {
        let me = account ?? null;
        if (!me) {
          setStage("account");
          me = how === "wallet" ? await signInWallet() : how === "existing" ? await signIn() : await signUp("Tapname", { fresh: how === "fresh" });
        }
        // the code is tied to this buyer now, so their payment is judged against the lower price
        if (applied && !(await applyCode(true))) throw new Error("The discount code can no longer be used. The price is back to normal; check it and try again.");
        setStage("checking");
        // A .qie name can change hands. If it has since this screen was opened, stop here and say so: the checkout
        // would refuse the payment anyway, but the person deserves to know why, before approving anything.
        if (p.qieName) {
          const now = await api<{ payee?: Address }>(`/api/resolve?to=${encodeURIComponent(`${p.qieName}.qie`)}`).catch(() => null);
          if (now?.payee && now.payee.toLowerCase() !== p.payee.toLowerCase()) {
            throw new Error(`${p.qieName}.qie has a new owner since you opened this page, so nothing was paid. Reload the page to see who it belongs to now.`);
          }
        }
        const balance = await publicClient.getBalance({ address: me.wallet });
        // In QUSDC the network fee is ours (or the wallet's own, a fraction of a cent), so no QIE is needed here.
        const need = useQusdc ? 0n : swapping ? swapValues.reduce((n, v) => n + v, 0n) : p.escrow?.stages ? p.escrow.stages.reduce((n, st) => n + centsToWei(st.cents, price), 0n) : wei;
        if (balance < need) {
          const back = p.returnPath ?? `/${p.slug}/pay?amount=${cents}${p.blockId ? `&block=${p.blockId}` : ""}`;
          router.push(`/add-money?need=${need.toString()}&back=${encodeURIComponent(back)}`);
          return;
        }
        let memoHash = ZERO32;
        const body = note.trim();
        if (p.noteRequired && !body) throw new Error("Write your message first.");
        if (body || anonymous) {
          const salt = newSalt();
          memoHash = noteHash(salt, body);
          const res = await fetch("/api/notes", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ memoHash, salt, body, private: isPrivate || !!p.escrow, anonymous }),
          });
          if (!res.ok) throw new Error("Your note could not be saved, so nothing was sent. Please try again.");
        }
        if (p.campaign) {
          // A pledge: held by the campaigns contract until the end time, then sent on or sent back.
          const data = encodeFunctionData({ abi: campaignsAbi, functionName: "pledge", args: [BigInt(p.campaign.id)] });
          await sendCalls(me, [{ target: ADDR.campaigns, value: wei, data }], (s) => setStage(s));
          router.push(`${p.campaign.back}?pledged=1`);
          return;
        }
        if (p.escrow) {
          // Held in escrow: nothing reaches the other person until the terms shown on this screen are met.
          const e = p.escrow;
          const open = (ref: Hex, memo: Hex) => encodeFunctionData({ abi: escrowAbi, functionName: "open", args: [p.payee, ref, memo, e.cancelBy, e.releaseAt, e.expiresAt] });
          // A commission opens one held deal per step. The buyer's brief rides with the first.
          const calls = e.stages
            ? e.stages.map((st, i) => ({ target: ADDR.escrow, value: centsToWei(st.cents, price), data: open(st.ref, i === 0 ? memoHash : ZERO32) }))
            : [{ target: ADDR.escrow, value: wei, data: open(p.blockRef, memoHash) }];
          await sendCalls(me, calls, (s) => setStage(s));
          router.push("/app/deals?opened=1");
          return;
        }
        const mainArgs = { name: p.qieName ?? "", payee: p.payee, ref: p.blockRef, memoHash, affiliate: p.affiliate ?? zeroAddress };
        const bumpArgs = p.bump ? { name: "", payee: p.payee, ref: p.bump.ref, memoHash: ZERO32, affiliate: zeroAddress } : null;
        const each = [mainArgs, ...(p.bump && withBump && bumpArgs ? [bumpArgs] : [])];
        let calls: { target: Address; value: bigint; data: Hex }[];
        if (useQusdc) {
          // One approval covers the payment and the extra; the checkout takes exactly what it pays on.
          calls = [
            { target: ADDR.qusdc, value: 0n, data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [ADDR.checkout, totalUnits] }) },
            ...each.map((a, i) => ({ target: ADDR.checkout, value: 0n, data: encodeFunctionData({ abi: checkoutAbi, functionName: "payQusdc", args: [a, units(parts[i])] }) })),
          ];
        } else if (swapping) {
          calls = each.map((a, i) => ({ target: ADDR.checkout, value: swapValues[i], data: encodeFunctionData({ abi: checkoutAbi, functionName: "paySwap", args: [a, units(parts[i])] }) }));
        } else {
          calls = each.map((a, i) => ({ target: ADDR.checkout, value: i === 0 ? mainWei : bumpWei, data: encodeFunctionData({ abi: checkoutAbi, functionName: "payNative", args: [a] }) }));
        }
        const result = await sendCalls(me, calls, (s) => setStage(s));
        router.push(`/r/${result.receiptIds[0]}?new=1${p.afterQuery ? `&${p.afterQuery}` : ""}`);
      } catch (e) {
        // A wallet confirms each part by itself, so a later part can stop after an earlier one is paid. Show what was paid.
        if (e instanceof SendError && e.sent > 0) {
          if (p.escrow) return router.push("/app/deals?opened=1");
          if (e.done[0]) return router.push(`/r/${e.done[0]}?new=1${p.afterQuery ? `&${p.afterQuery}` : ""}`);
        }
        setStage("idle");
        setError(e instanceof SendError || e instanceof Error ? e.message : "Something went wrong. No money moved.");
      }
  };

  return (
    <div className="screen" style={{ padding: 0, gap: 0, ["--screen-bg" as string]: "var(--page-bg)" }}>
      <div style={{ height: 96, position: "relative" }} aria-hidden="true">
        <svg width="100%" height="96" viewBox="0 0 390 96" preserveAspectRatio="xMidYMid slice">
          <circle cx="70" cy="50" r="24" fill="#FFD3E0" opacity="0.85" />
          <circle cx="330" cy="38" r="15" fill="#FFE8A3" />
          <circle cx="360" cy="84" r="9" fill="#BFEBD9" />
          <path d="M196 30l4 9 9 1-7 6 2 9-8-5-8 5 2-9-7-6 9-1z" fill="#fff" stroke="#3B2A3A" strokeWidth="2" strokeLinejoin="round" />
        </svg>
      </div>
      <div
        className="stack"
        style={{ background: "var(--paper)", borderTop: "var(--line)", borderRadius: "36px 36px 0 0", padding: "0 20px 22px", gap: 14, flexGrow: 1, position: "relative" }}
      >
        <Link href={p.slug ? `/${p.slug}` : "/"} className="round-btn" aria-label="Close" style={{ position: "absolute", right: 16, top: 16 }}>
          <Icon name="close" size={18} stroke={3.200} />
        </Link>
        <div style={{ display: "flex", justifyContent: "center", marginTop: -44 }}>
          <div style={{ width: 84, height: 84, borderRadius: "50%", background: "var(--lavender)", border: "var(--line)", boxShadow: "var(--drop)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Mochi size={58} />
          </div>
        </div>
        <div className="stack center" style={{ gap: 6, alignItems: "center" }}>
          <h1 className="display" style={{ fontSize: 24, overflowWrap: "anywhere" }}>{p.title}</h1>
          {p.subtitle && <p className="strong" style={{ fontSize: 14.5, fontWeight: 700, overflowWrap: "anywhere" }}>{p.subtitle}</p>}
          <div className="row wrap" style={{ justifyContent: "center", gap: 6 }}>
            {p.qieName ? (
              <span className="pill bg-mint"><Icon name="check" size={13} stroke={3.400} /> {p.qieName}.qie · real name</span>
            ) : (
              p.slug && <span className="pill">{p.slug}</span>
            )}
            {p.verifiedPerson && (
            <span className="pill bg-butter" data-testid="verified-person" title="QIE Pass says a checked person holds this account. We did not check, and we do not know who they are.">
              <Icon name="check" size={13} stroke={3.400} /> Verified person · QIE Pass
            </span>
            )}
            <span className="pill">{p.received === 0 ? "new: no payments yet" : `${plural(p.received, "payment")} received`}</span>
          </div>
          {p.received === 0 ? (
            <p className="small muted">Nobody has paid this page before. Check it is the person you mean.</p>
          ) : paidBefore === 0 ? (
            <p className="small muted" data-testid="first-time">This is the first time you pay {p.displayName}. Check the name before you approve.</p>
          ) : paidBefore ? (
            <p className="small muted" data-testid="paid-before">You have paid {p.displayName} {paidBefore === 1 ? "once" : `${paidBefore} times`} before.</p>
          ) : null}
        </div>

        {!p.fixedAmount && (
        <div role="group" aria-label="Amount" style={{ display: "grid", gridTemplateColumns: `repeat(${p.amounts.length + (p.noCustom ? 0 : 1)}, minmax(0, 1fr))`, gap: 8 }}>
          {p.amounts.map((c) => {
            const on = !custom && cents === c;
            return (
              <button key={c} type="button" aria-pressed={on} disabled={busy} onClick={() => { setCustom(false); setCents(c); }} className={`btn ${on ? "accent" : ""}`} style={{ minHeight: 54, padding: 0, fontSize: 17, boxShadow: on ? "0 1px 0 var(--ink)" : "var(--drop-sm)", transform: on ? "translateY(3px)" : undefined }}>
                {p.amountLabels?.[c] ? <span style={{ display: "flex", flexDirection: "column", fontSize: 12.5, lineHeight: 1.2 }}><span>{p.amountLabels[c]}</span><span style={{ fontFamily: "var(--font-body)", fontWeight: 900 }}>{formatUsd(c).replace(".00", "")}</span></span> : formatUsd(c).replace(".00", "")}
              </button>
            );
          })}
          {!p.noCustom && <button type="button" aria-pressed={custom} disabled={busy} onClick={() => { setCustom(true); pickCustom(customText); }} className={`btn ${custom ? "accent" : ""}`} style={{ minHeight: 54, padding: 0, fontSize: 14, boxShadow: custom ? "0 1px 0 var(--ink)" : "var(--drop-sm)", transform: custom ? "translateY(3px)" : undefined }}>
            Other
          </button>}
        </div>
        )}
        {custom && !p.fixedAmount && (
          <label className="field">
            <span className="display" style={{ fontSize: 20 }}>$</span>
            <input inputMode="decimal" value={customText} onChange={(e) => pickCustom(e.target.value.replace(/[^0-9.]/g, ""))} aria-label="Amount in dollars" disabled={busy} style={{ fontFamily: "var(--font-display)", fontSize: 20 }} />
            <span className="small muted">{formatUsd(least)} to $500</span>
          </label>
        )}

        {p.bump && (
          <label className="card flat bg-butter row" style={{ borderRadius: 18, padding: "10px 12px", gap: 10 }}>
            <input type="checkbox" checked={withBump} onChange={(e) => setWithBump(e.target.checked)} disabled={busy} style={{ width: 22, height: 22, flexShrink: 0 }} />
            <span className="small strong" style={{ fontSize: 13.5 }}>Add &ldquo;{p.bump.title}&rdquo; for {formatUsd(p.bump.cents).replace(".00", "")}</span>
          </label>
        )}
        {p.codeFor && (
          <div className="stack" style={{ gap: 4 }}>
            <div className="row">
              <input className="input" aria-label="Discount code" placeholder="Discount code (optional)" value={code} maxLength={24} disabled={busy} onChange={(e) => setCode(e.target.value.toUpperCase())} />
              <button type="button" className="btn small" disabled={busy || code.length < 3} onClick={() => applyCode()}>Apply</button>
            </div>
            {applied && <p className="small strong" role="status">{applied.floored ? `${applied.code}: ${applied.percent}% off would go under $0.50, the least a payment can be, so the price is $0.50.` : `${applied.code}: ${applied.percent}% off applied.`}</p>}
            {codeError && <p className="small" role="alert">{codeError}</p>}
          </div>
        )}
        {!p.hideNote && (
        <div className="stack" style={{ gap: 6 }}>
          <label htmlFor="pay-note" className="label" style={{ paddingLeft: 6 }}>{p.noteLabel ?? "Say something nice (optional)"}</label>
          <textarea id="pay-note" className="textarea" rows={2} maxLength={280} value={note} onChange={(e) => setNote(e.target.value)} disabled={busy} placeholder={p.escrow ? "Only the two of you will see this" : isPrivate ? "Only they will see this note" : "Your note shows on their thank-you wall"} />
          {!p.escrow && <div className="row wrap" style={{ gap: "2px 16px", paddingLeft: 4 }}>
            <label className="row small" style={{ gap: 6, minHeight: 40 }}>
              <input type="checkbox" checked={isPrivate} onChange={(e) => setPrivate(e.target.checked)} disabled={busy} style={{ width: 18, height: 18 }} /> Keep my note private
            </label>
            <label className="row small" style={{ gap: 6, minHeight: 40 }}>
              <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} disabled={busy} style={{ width: 18, height: 18 }} /> Do not show my name
            </label>
          </div>}
        </div>
        )}
        {p.escrow && (
          <section className="card bg-lavender stack" style={{ borderRadius: 20, gap: 6, padding: "12px 14px" }} aria-label="How your money is held">
            <span className="display" style={{ fontSize: 14.5 }}>Your money waits in a locked box</span>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, fontWeight: 700, lineHeight: 1.45 }}>
              {p.escrow.terms.map((t) => <li key={t}>{t}</li>)}
            </ul>
            <span className="small">There is no referee. Nobody, including us, can open the box or decide for you.</span>
          </section>
        )}

        {canQusdc && (
          <div className="stack" style={{ gap: 6 }} role="radiogroup" aria-label="Pay with">
            <span className="label" style={{ paddingLeft: 6 }}>Pay with</span>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" role="radio" aria-checked={token === "qie"} className={`btn grow ${token === "qie" ? "primary" : ""}`} onClick={() => setToken("qie")} disabled={busy}>QIE</button>
              <button type="button" role="radio" aria-checked={token === "qusdc"} className={`btn grow ${token === "qusdc" ? "primary" : ""}`} onClick={() => setToken("qusdc")} disabled={busy} data-testid="pay-qusdc">
                Dollars (QUSDC)
              </button>
            </div>
            <span className="small muted" style={{ paddingLeft: 6 }}>You hold {formatUsd(Number(myQusdc! / 10_000n))} in QUSDC.</span>
          </div>
        )}

        <div className="card dashed stack" style={{ gap: 7, borderRadius: 18, padding: "12px 14px" }}>
          <div className="kv"><span>{p.displayName} gets{p.escrow ? ", when paid out" : p.campaign ? ", if the goal is reached" : ""}{dollars ? ", in QUSDC" : ""}</span><span>{dollars ? usdUnits(totalUnits - (totalUnits * BigInt(CHECKOUT.feeBps)) / 10_000n) : formatUsd(totalCents - feeCents)}</span></div>
          <div className="kv"><span>Tapname fee ({CHECKOUT.feeBps / 100}%)</span><span>{dollars ? usdUnits((totalUnits * BigInt(CHECKOUT.feeBps)) / 10_000n) : feeCents === 0 && feeWei > 0n ? "under $0.01" : formatUsd(feeCents)}</span></div>
          <div className="kv"><span>Network fee</span><span data-testid="network-fee">{words.wallet ? "under 1 cent, from your wallet" : "free, on us"}</span></div>
          <div className="divider" />
          <div className="kv" style={{ fontSize: 15.5 }}>
            <span className="strong">You pay</span>
            <span className="display" data-testid="total">{price ? shownTotal : "…"}</span>
          </div>
          <p className="small muted" data-testid="pay-explainer">
            {!price
              ? "The price of QIE could not be read just now. Please reload."
              : useQusdc
                ? `Paid in QUSDC, a dollar coin, so the amount is exact. Anyone can see this payment.`
                : swapping
                  ? `${p.displayName} is paid in dollars: your QIE is changed into exactly ${formatUsd(exactCents)} of QUSDC inside this payment, on QIE's own exchange, which costs about ${swapCostPct.toFixed(1)}% today. Whatever is not used comes back to you. Anyone can see this payment.`
                  : `About ${formatUsd(totalCents)}. The price of QIE moves, so the dollar figure is an estimate; the QIE amount is exact. Anyone can see this payment.`}
          </p>
          {swapWanted && !swapFits && <p className="small" data-testid="swap-note">{p.displayName} asks to be paid in dollars, but a payment over $20 cannot be changed into dollars in one step, so this one goes in QIE.</p>}
          {quoting && <p className="small" data-testid="swap-note" role="status">Asking QIE&apos;s exchange for the price in dollars…</p>}
          {swapFits && quotes === null && <p className="small" data-testid="swap-note">{p.displayName} asks to be paid in dollars, but QIE&apos;s exchange could not be reached just now, so this one goes in QIE.</p>}
          {swapFits && quotes && !swapping && <p className="small" data-testid="swap-note">{p.displayName} asks to be paid in dollars, but the exchange price is too far from the market right now, so this one goes in QIE.</p>}
          {account && (
            <Link href={`/add-money?back=${encodeURIComponent(p.returnPath ?? `/${p.slug}/pay?amount=${cents}${p.blockId ? `&block=${p.blockId}` : ""}`)}`} className="small strong" style={{ minHeight: 32, display: "inline-flex", alignItems: "center" }}>
              Pocket empty? Add money
            </Link>
          )}
        </div>

        {error && <p role="alert" className="notice bad">{error}</p>}
        {!words.wallet && account?.kind !== "wallet" && inApp && <p className="notice warn" data-testid="in-app">You are in an app&apos;s own browser, where Face ID sign-in often does not work. Open this page in Safari or Chrome{"\u00a0"}(the menu usually says &ldquo;Open in browser&rdquo;).</p>}
        {!supported && !words.wallet && <p className="notice warn">This browser cannot use passkeys. Open this page in Safari, Chrome or Edge on a phone or computer with a screen lock.</p>}

        <div className="stack push" style={{ gap: 8 }}>
          <button type="button" className="btn primary big block" disabled={!valid || busy || quoting || (!supported && !words.wallet)} onClick={() => pay("new")}>
            {busy ? <span className="spinner" aria-hidden="true" /> : <Icon name={words.wallet ? "lock" : "face"} size={26} stroke={2.400} />}
            {busy ? (stage === "approve" ? words.waiting : STAGE_LABEL[stage as Exclude<Stage, "idle">]) : `${words.act} ${p.campaign ? "pledge" : "pay"} ${formatUsd(totalCents)}`}
          </button>
          {account === null && !busy && <WalletButton verb={p.campaign ? "Pledge" : "Pay"} disabled={!valid || quoting} onPress={() => pay("wallet")} />}
          {account === null && !busy && !returning && (
            <button type="button" className="btn ghost" disabled={quoting} onClick={() => pay("existing")}>I already have an account</button>
          )}
          {account === null && !busy && returning && (
            <button type="button" className="btn ghost" onClick={() => pay("fresh")}>Make a new account instead</button>
          )}
          {words.wallet && calls2 > 1 && !busy && <p className="small muted center">Your wallet will ask {calls2} times, once for each part.</p>}
          <p className="small muted center">{p.campaign ? `Held by a contract with no owner until ${p.campaign.ends}. If the goal is missed, all of it comes back to you.` : p.escrow ? `Held by a contract with no owner until then. It can only go to you or to ${p.displayName}.` : `Goes straight to ${p.displayName}. Nobody can hold or freeze it.`}</p>
        </div>
      </div>
    </div>
  );
}
