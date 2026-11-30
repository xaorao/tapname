"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccount } from "@/lib/account";
import { type GiftLink, forgetLink, parseFragment, sweep, waitingAt } from "@/lib/giftlink";
import { passkeysSupported } from "@/lib/passkey";
import { type Price, formatQie, formatUsd, getPrice, weiToCents } from "@/lib/price";
import { Icon } from "./Icon";
import { Mochi } from "./Mochi";

type State = "reading" | "bad" | "empty" | "ready" | "working" | "done";

/** Opened from a money link. Someone with no account can make one here and collect in one go. */
export function Collect() {
  const { account, signUp, signIn } = useAccount();
  const [link, setLink] = useState<GiftLink | null>(null);
  const [state, setState] = useState<State>("reading");
  const [waiting, setWaiting] = useState(0n);
  const [got, setGot] = useState(0n);
  const [price, setPrice] = useState<Price | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Read the link from the address bar, and again if a different link is opened in the same tab.
    const read = () => {
      const l = parseFragment(window.location.hash);
      setError(null);
      if (!l) {
        setLink(null);
        return setState("bad");
      }
      setLink(l);
      setState("reading");
      waitingAt(l.address)
        .then((b) => {
          setWaiting(b);
          setState(b > 0n ? "ready" : "empty");
        })
        .catch(() => setState("bad"));
    };
    read();
    getPrice().then(setPrice).catch(() => undefined);
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  const money = (wei: bigint) => (price ? formatUsd(weiToCents(wei, price)) : `${formatQie(wei)} QIE`);

  async function collect(existing: boolean) {
    if (!link) return;
    setError(null);
    setState("working");
    try {
      const me = account ?? (existing ? await signIn() : await signUp("Tapname"));
      const arrived = await sweep(link, me.wallet);
      if (arrived === 0n) return setState("empty");
      forgetLink(link.address);
      setGot(arrived);
      setState("done");
    } catch (e) {
      setError((e as Error).message);
      setState("ready");
    }
  }

  const frame = (children: React.ReactNode) => (
    <div className="screen" style={{ ["--screen-bg" as string]: "var(--wash-butter)", color: "var(--on-wash)", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
      {children}
    </div>
  );

  if (state === "reading") return frame(<span className="spinner" aria-label="Opening the link" />);
  if (state === "bad")
    return frame(
      <>
        <Mochi mood="worried" size={120} />
        <h1 className="display" style={{ fontSize: 26 }}>This link is not complete</h1>
        <p style={{ fontWeight: 700 }}>Ask the person who sent it to copy the whole link again.</p>
        <Link href="/" className="btn block">Go to the start</Link>
      </>,
    );
  if (state === "empty")
    return frame(
      <>
        <Mochi mood="sleepy" size={120} />
        <h1 className="display" style={{ fontSize: 26 }}>Nothing is waiting here</h1>
        <p style={{ fontWeight: 700 }}>This money was already collected, or the sender took it back.</p>
        <Link href={account ? "/app/money" : "/"} className="btn block">{account ? "See my money" : "Go to the start"}</Link>
      </>,
    );
  if (state === "done")
    return frame(
      <>
        <div className="bob"><Mochi mood="love" size={150} title="Mochi hugging a heart" /></div>
        <h1 className="display pop" style={{ fontSize: 32 }}>It is yours!</h1>
        <p className="strong" style={{ fontSize: 16 }} data-testid="collected">{money(got)} is in your pocket now.</p>
        <Link href={account?.page ? "/app/money" : "/start"} className="btn primary big block">{account?.page ? "See my money" : "Make my page"}</Link>
        {!account?.page && <Link href="/send" className="btn ghost">Not now</Link>}
      </>,
    );

  return frame(
    <>
      <span className="jp" lang="ja" style={{ letterSpacing: 3 }}>おくりもの</span>
      <div className="bob"><Mochi mood="joy" size={150} title="Mochi holding a gift" /></div>
      <h1 className="display" style={{ fontSize: 30 }}>Someone sent you <span data-testid="waiting">{money(waiting)}</span></h1>
      <p style={{ fontWeight: 700 }}>
        {account ? "Collect it into your account." : "Make an account with your face or fingerprint and it is yours. No app, no secret words."}
      </p>
      <p className="small" style={{ color: "var(--wash-muted, #6b4a63)" }}>{formatQie(waiting)} QIE is waiting. The link pays its own tiny network fee.</p>
      {error && <p role="alert" className="notice bad">{error}</p>}
      {!passkeysSupported() && !account && <p className="notice warn">This browser cannot use passkeys. Open the link in Safari, Chrome or Edge.</p>}
      <button type="button" className="btn primary big block" disabled={state === "working"} onClick={() => collect(false)}>
        {state === "working" ? <span className="spinner" /> : <Icon name="face" size={24} stroke={2.400} />}
        {state === "working" ? "Collecting…" : account ? "Collect it" : "Collect with Face ID"}
      </button>
      {!account && state !== "working" && <button type="button" className="btn ghost" onClick={() => collect(true)}>I already have an account</button>}
    </>,
  );
}
