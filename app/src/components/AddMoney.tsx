"use client";

import Link from "next/link";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { useAccount } from "@/lib/account";
import { publicClient } from "@/lib/chain";
import { shortAddress } from "@/lib/format";
import { type Price, formatQie, formatUsd, getPrice, weiToCents } from "@/lib/price";
import { CopyButton } from "./CopyButton";
import { Icon } from "./Icon";
import { WalletButton } from "./WalletButton";
import { Mochi } from "./Mochi";

/** How to get QIE into the account: from a friend, or from an exchange or wallet. Watches for it to arrive. */
export function AddMoney({ need, back }: { need: string | null; back: string | null }) {
  const { account, signIn } = useAccount();
  const [balance, setBalance] = useState<bigint | null>(null);
  const [price, setPrice] = useState<Price | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const needWei = need ? BigInt(need) : null;
  // undefined while we ask whether this account can be given trial money; null when it cannot be asked
  const [trial, setTrial] = useState<{ available: boolean; cents: number; left: number } | null | undefined>(undefined);
  const [trialState, setTrialState] = useState<"idle" | "sending" | "sent">("idle");

  useEffect(() => {
    getPrice().then(setPrice).catch(() => setPrice(null));
  }, []);

  useEffect(() => {
    if (!account) return;
    fetch("/api/try")
      .then((r) => (r.ok ? r.json() : null))
      .then((t) => setTrial(t))
      .catch(() => setTrial(null));
  }, [account]);

  const takeTrial = async () => {
    setTrialState("sending");
    setError(null);
    const res = await fetch("/api/try", { method: "POST" }).catch(() => null);
    if (res?.ok) return setTrialState("sent");
    setTrialState("idle");
    setError(((await res?.json().catch(() => null)) as { error?: string } | null)?.error ?? "The trial money could not be sent. Try again.");
  };

  useEffect(() => {
    if (!account) return;
    let alive = true;
    const read = () =>
      publicClient
        .getBalance({ address: account.wallet })
        .then((b) => alive && setBalance(b))
        .catch(() => undefined);
    read();
    const t = setInterval(read, 2500);
    QRCode.toString(account.wallet, { type: "svg", margin: 1, color: { dark: "#3B2A3A", light: "#FFFFFF" } }).then(setQr).catch(() => setQr(null));
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [account]);

  if (account === undefined) return <div className="screen" style={{ ["--screen-bg" as string]: "var(--wash-sky)" }} aria-busy="true" />;

  if (account === null) {
    return (
      <div className="screen" style={{ ["--screen-bg" as string]: "var(--wash-sky)", color: "var(--on-wash)", alignItems: "center", justifyContent: "center" }}>
        <Mochi mood="curious" size={110} />
        <h1 className="display center" style={{ fontSize: 24 }}>Sign in to see your pocket</h1>
        {error && <p role="alert" className="notice bad">{error}</p>}
        <button type="button" className="btn primary big block" onClick={() => signIn("passkey").catch((e: Error) => setError(e.message))}>
          <Icon name="face" size={24} /> Sign in with your passkey
        </button>
        <WalletButton verb="Sign in" onPress={() => { setError(null); signIn("wallet").catch((e: Error) => setError(e.message)); }} />
        <Link href="/start" className="btn ghost">I am new here</Link>
      </div>
    );
  }

  const enough = needWei !== null && balance !== null && balance >= needWei;
  const usd = (wei: bigint) => (price ? formatUsd(weiToCents(wei, price)) : `${formatQie(wei)} QIE`);

  return (
    <div className="screen" style={{ ["--screen-bg" as string]: "var(--wash-sky)", color: "var(--on-wash)" }}>
      <div className="row">
        <Link href={back ?? "/app/money"} className="round-btn bg-cream" aria-label="Back"><Icon name="back" stroke={3} /></Link>
        <div className="stack" style={{ gap: 0 }}>
          <span className="jp" lang="ja" style={{ color: "var(--wash-muted, #2f5562)" }}>おかねを いれる</span>
          <h1 className="display" style={{ fontSize: 23 }}>Fill your pocket</h1>
        </div>
      </div>

      <div className={`card flat row ${enough ? "bg-mint" : "bg-cream"}`} aria-live="polite">
        <Mochi mood={enough ? "joy" : "curious"} size={54} />
        <p style={{ fontSize: 13.5, fontWeight: 700 }} data-testid="pocket">
          {balance === null
            ? "Reading your pocket…"
            : needWei === null
              ? <>Your pocket has <strong>{usd(balance)}</strong> ({formatQie(balance)} QIE).</>
              : enough
                ? <>The money arrived! Your pocket has <strong>{formatQie(balance)} QIE</strong>.</>
                : <>Your pocket has <strong>{formatQie(balance)} QIE</strong>. You need <strong>{formatQie(needWei)} QIE</strong> ({usd(needWei)}). Pick a way to top up.</>}
        </p>
      </div>

      {trial === undefined && !enough && balance !== null && (
        // holds the offer's place while it is checked, so nothing on the screen jumps when it appears
        <section className="card bg-mint stack" style={{ borderRadius: 24, gap: 8 }} aria-busy="true" data-testid="trial-checking">
          <h2 className="display" style={{ fontSize: 16 }}>Just trying it out?</h2>
          <p className="small" style={{ fontSize: 13 }}>Checking whether we can put a little QIE in your new account to try one payment…</p>
          <div className="btn block" aria-hidden="true" style={{ visibility: "hidden" }}>.</div>
        </section>
      )}
      {trial?.available && !enough && trialState !== "sent" && (
        <section className="card bg-mint stack" style={{ borderRadius: 24, gap: 8 }} data-testid="trial">
          <div className="row between">
            <h2 className="display" style={{ fontSize: 16 }}>Just trying it out?</h2>
            {trial.left <= 50 && <span className="pill">{trial.left} left</span>}
          </div>
          <p className="small" style={{ fontSize: 13 }}>We will put {formatUsd(trial.cents)} of QIE in your new account so you can make one real payment. Once per person, from a small fund we set aside.</p>
          <button type="button" className="btn primary block" onClick={takeTrial} disabled={trialState === "sending"}>
            {trialState === "sending" ? <span className="spinner" aria-hidden="true" /> : null} {trialState === "sending" ? "Sending…" : `Give me ${formatUsd(trial.cents)} to try it`}
          </button>
        </section>
      )}
      {trialState === "sent" && !enough && <p className="notice good" role="status">On its way. It arrives in a few seconds.</p>}
      {error && <p role="alert" className="notice bad">{error}</p>}

      <section className="card bg-pink-soft stack" style={{ borderRadius: 24, gap: 8 }}>
        <div className="row between">
          <h2 className="display" style={{ fontSize: 16 }}>Ask a friend</h2>
          <span className="pill">fastest</span>
        </div>
        <p className="small" style={{ fontSize: 13 }}>
          {account.page
            ? "Anyone can send money to your name. It lands in seconds."
            : "Send a friend your account address. It lands in seconds."}
        </p>
        <div className="row" style={{ background: "#fff6ec", border: "var(--line-thin)", borderRadius: 16, padding: "4px 4px 4px 14px" }}>
          <span className="display grow" style={{ fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {account.page ? account.page.handle : shortAddress(account.wallet)}
          </span>
          <CopyButton text={account.page ? `${window.location.origin}/${account.page.handle}` : account.wallet} label={account.page ? "Copy link" : "Copy"} />
        </div>
      </section>

      <section className="card bg-cream stack" style={{ borderRadius: 24, gap: 8 }}>
        <h2 className="display" style={{ fontSize: 16 }}>Send from an exchange or wallet</h2>
        <p className="small" style={{ fontSize: 13 }}>{account.kind === "wallet" ? "Your pocket is your own wallet. Send QIE to it on the QIE network, like always." : "Already have QIE somewhere? Withdraw it to this address on the QIE network."}</p>
        <div className="row" style={{ alignItems: "center", gap: 12 }}>
          {qr && <div aria-label="QR code of your account address" role="img" style={{ width: 96, height: 96, flexShrink: 0, border: "var(--line-thin)", borderRadius: 14, overflow: "hidden", background: "#fff" }} dangerouslySetInnerHTML={{ __html: qr }} />}
          <div className="stack" style={{ gap: 6, minWidth: 0 }}>
            <span className="mono" style={{ overflowWrap: "anywhere" }} data-testid="address">{account.wallet}</span>
            <div className="row wrap" style={{ gap: 6 }}>
              <CopyButton text={account.wallet} label="Copy address" />
              <span className="pill bg-butter">QIE network only</span>
            </div>
          </div>
        </div>
      </section>

      <section className="card dashed bg-cream stack" style={{ borderRadius: 24, gap: 6 }}>
        <div className="row between">
          <h2 className="display" style={{ fontSize: 16 }}>Pay with a card</h2>
          <span className="pill bg-butter">not ready yet</span>
        </div>
        <p className="small" style={{ fontSize: 13 }}>No card service sells QIE today. We will say so here the day one does, and not before.</p>
      </section>

      <div className="stack push" style={{ gap: 8 }}>
        {back && (
          <Link href={back} className={`btn big block ${enough || needWei === null ? "primary" : ""}`} aria-disabled={needWei !== null && !enough}>
            {needWei === null ? "Done" : enough ? "Back to pay" : "Waiting for money…"}
          </Link>
        )}
        <p className="small center" style={{ color: "var(--wash-muted, #2f5562)" }}>This screen updates on its own when money lands.</p>
      </div>
    </div>
  );
}
