"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, useAccount, type PageInfo } from "@/lib/account";
import { PRODUCT } from "@/lib/config";
import { handleProblem, normaliseHandle } from "@/lib/handle";
import { inAppBrowser, passkeysSupported, renamePasskey } from "@/lib/passkey";
import { Icon } from "./Icon";
import { Mochi } from "./Mochi";
import { WalletButton } from "./WalletButton";

type Check = { state: "empty" | "checking" | "free" | "taken"; reason?: string; ownsName?: boolean };

/** First run: pick a name, lock it with a passkey, and land on your own page. */
export function Claim({ initial }: { initial: string }) {
  const router = useRouter();
  const { account, signUp, signIn, setPage } = useAccount();
  const [owned, setOwned] = useState<string[]>([]);
  const [handle, setHandle] = useState(initial);
  const [check, setCheck] = useState<Check>({ state: initial ? "checking" : "empty" });
  const [step, setStep] = useState<"name" | "key">("name");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [supported, setSupported] = useState(true);

  const [inApp, setInApp] = useState(false);
  useEffect(() => {
    setSupported(passkeysSupported());
    setInApp(inAppBrowser());
  }, []);
  // Someone who already has a page is sent to it, except while this screen is finishing a new one itself.
  const finishing = useRef(false);
  useEffect(() => {
    if (account?.page && !finishing.current) router.replace("/app");
  }, [account, router]);

  useEffect(() => {
    if (!handle) return setCheck({ state: "empty" });
    const problem = handleProblem(handle);
    if (problem) return setCheck({ state: "taken", reason: problem });
    setCheck({ state: "checking" });
    const t = setTimeout(async () => {
      try {
        const r = await api<{ ok: boolean; reason?: string; ownsName?: boolean }>(`/api/pages?handle=${encodeURIComponent(handle)}`);
        setCheck(r.ok ? { state: "free", ownsName: r.ownsName } : { state: "taken", reason: r.reason });
      } catch {
        setCheck({ state: "taken", reason: "We could not check that name. Try again." });
      }
    }, 350);
    return () => clearTimeout(t);
  }, [handle, account?.wallet]);

  // Someone who came in with a wallet may already own .qie names. Offer them: their page can sit at a real name.
  const isWallet = account?.kind === "wallet";
  useEffect(() => {
    if (!isWallet) return setOwned([]);
    let alive = true;
    api<{ names: string[] }>("/api/account/names")
      .then((r) => alive && setOwned(r.names))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [isWallet, account?.wallet]);

  const withWallet = () => {
    setBusy(true);
    setError(null);
    signIn("wallet")
      .then((a) => a.page && router.push("/app"))
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  };

  async function finish() {
    setBusy(true);
    setError(null);
    finishing.current = true;
    try {
      // A returning browser signs in first; if that account already has a page, it goes there instead.
      const me = account ?? (await signUp(handle));
      if (me.page) return router.push("/app");
      const { page } = await api<{ page: PageInfo }>("/api/pages", { method: "POST", body: JSON.stringify({ handle }) });
      setPage(page);
      if (me.kind !== "wallet") void renamePasskey(me.credentialId, page.handle);
      router.push("/app?welcome=1");
    } catch (e) {
      finishing.current = false;
      setError((e as Error).message);
      setBusy(false);
    }
  }

  if (step === "key") {
    return (
      <div className="screen" style={{ ["--screen-bg" as string]: "var(--wash-green)", color: "var(--on-wash)" }}>
        <div className="row">
          <button type="button" className="round-btn bg-cream" aria-label="Back" onClick={() => setStep("name")} disabled={busy}><Icon name="back" stroke={3} /></button>
          <div className="grow" style={{ height: 14, borderRadius: 999, background: "#fff6ec", border: "var(--line)", overflow: "hidden" }} role="progressbar" aria-valuenow={2} aria-valuemin={1} aria-valuemax={3} aria-label="Step 2 of 3">
            <div style={{ width: "66%", height: "100%", background: "var(--pink)", borderRight: "var(--line)" }} />
          </div>
          <span className="strong" style={{ fontSize: 13 }}>2 of 3</span>
        </div>
        <div className="stack center" style={{ gap: 8, marginTop: 6 }}>
          <span className="jp" lang="ja" style={{ color: "var(--wash-muted, #4e5b52)", letterSpacing: 2 }}>かぎを つくろう</span>
          <h1 className="display" style={{ fontSize: 28 }}>Your face is your key</h1>
          <p style={{ fontSize: 15, fontWeight: 700, padding: "0 8px" }}>
            <strong>{handle}</strong> is free. Lock it with Face ID or your fingerprint so only you can use it.
          </p>
        </div>
        <div style={{ display: "flex", justifyContent: "center" }}>
          <div style={{ width: 210, height: 210, borderRadius: 48, background: "#fff6ec", border: "3px solid var(--ink)", boxShadow: "var(--drop-lg)", display: "flex", alignItems: "center", justifyContent: "center", position: "relative" }}>
            <svg aria-hidden="true" width="174" height="174" viewBox="0 0 190 190" style={{ position: "absolute", left: 15, top: 15 }} fill="none" stroke="#3B2A3A" strokeWidth="6" strokeLinecap="round">
              <path d="M10 46V26a16 16 0 0116-16h20M144 10h20a16 16 0 0116 16v20M180 144v20a16 16 0 01-16 16h-20M46 180H26a16 16 0 01-16-16v-20" />
            </svg>
            <Mochi mood="happy" size={132} title="Mochi looking into the Face ID frame" />
          </div>
        </div>
        <div className="stack">
          <div className="card flat bg-cream row" style={{ borderRadius: 18, padding: "10px 14px" }}>
            <span className="icon-tile bg-butter"><Icon name="lock" size={18} /></span>
            <span className="small" style={{ fontSize: 13.5 }}>Your key stays inside this device. We never see it.</span>
          </div>
          <div className="card flat bg-cream row" style={{ borderRadius: 18, padding: "10px 14px" }}>
            <span className="icon-tile bg-lavender"><Icon name="note" size={18} /></span>
            <span className="small" style={{ fontSize: 13.5 }}>Nothing to write down. No 12 secret words.</span>
          </div>
        </div>
        {error && <p role="alert" className="notice bad">{error}</p>}
        {inApp && <p className="notice warn" data-testid="in-app">You are in an app&apos;s own browser, where Face ID sign-in often does not work. Open this page in Safari or Chrome{"\u00a0"}(the menu usually says &ldquo;Open in browser&rdquo;).</p>}
        {!supported && <p className="notice warn">This browser cannot use passkeys. Open this page in Safari, Chrome or Edge on a device with a screen lock.</p>}
        <div className="stack push">
          <button type="button" className="btn primary big block" onClick={finish} disabled={busy || !supported}>
            {busy ? <span className="spinner" aria-hidden="true" /> : <Icon name="face" size={24} stroke={2.400} />}
            {busy ? "Making your page…" : "Lock it with Face ID"}
          </button>
        </div>
      </div>
    );
  }

  const canGo = check.state === "free";
  return (
    <div className="screen" style={{ overflow: "hidden" }}>
      <svg aria-hidden="true" width="440" height="560" viewBox="0 0 440 560" style={{ position: "absolute", left: 0, top: 0, pointerEvents: "none" }}>
        <circle cx="404" cy="70" r="46" fill="#FFD3E0" />
        <circle cx="20" cy="250" r="22" fill="#BFEBD9" />
        <circle cx="398" cy="470" r="18" fill="#FFE8A3" />
        <path d="M58 104l4 9 9 1-7 6 2 9-8-5-8 5 2-9-7-6 9-1z" fill="#FFE8A3" stroke="#3B2A3A" strokeWidth="2" strokeLinejoin="round" />
      </svg>
      <div className="row between" style={{ position: "relative" }}>
        <Link href="/" className="display" style={{ fontSize: 20, textDecoration: "none" }}>{PRODUCT.wordmark}</Link>
        {!account && (
          <button type="button" className="btn small" onClick={() => signIn("passkey").then((a) => router.push(a.page ? "/app" : "/start")).catch((e: Error) => setError(e.message))}>
            Sign in
          </button>
        )}
      </div>
      <div style={{ display: "flex", justifyContent: "center", position: "relative" }} className="bob">
        <Mochi mood="joy" size={150} title="Mochi the mascot, waving" />
      </div>
      <div className="stack center" style={{ gap: 8, position: "relative" }}>
        <span className="jp" lang="ja" style={{ letterSpacing: 2 }}>なまえで おくろう</span>
        <h1 className="display" style={{ fontSize: 32, textWrap: "balance" }}>{PRODUCT.tagline}</h1>
        <p style={{ fontSize: 15, fontWeight: 700, padding: "0 6px" }}>One cute page for everything you make. Friends tap, smile at their phone, and you are paid.</p>
      </div>
      <form className="stack" style={{ position: "relative", gap: 10 }} onSubmit={(e) => { e.preventDefault(); if (!canGo) return; if (account) void finish(); else setStep("key"); }}>
        <label htmlFor="handle" className="label" style={{ paddingLeft: 6 }}>Pick your name</label>
        <div className="field" style={{ minHeight: 60 }}>
          <input id="handle" value={handle} onChange={(e) => setHandle(normaliseHandle(e.target.value).replace(/[^a-z0-9-]/g, "").slice(0, 24))} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="yourname" aria-describedby="handle-status" className="display" style={{ fontFamily: "var(--font-display)", fontSize: 20 }} />
          {check.state === "free" && <span className="pill bg-mint"><Icon name="check" size={13} stroke={3.400} /> free</span>}
          {check.state === "checking" && <span className="spinner" aria-hidden="true" />}
        </div>
        <p id="handle-status" className="small" aria-live="polite" style={{ minHeight: 18, paddingLeft: 6 }}>
          {check.state === "taken" && check.reason}
          {check.state === "free" && (check.ownsName ? `You own ${handle}.qie, so your page will carry the real-name mark.` : `Your page will be at ${typeof window === "undefined" ? "" : window.location.host}/${handle}`)}
        </p>
        {inApp && !account && <p className="notice warn" data-testid="in-app">You are in an app&apos;s own browser, where Face ID sign-in often does not work. Open this page in Safari or Chrome{"\u00a0"}(the menu usually says &ldquo;Open in browser&rdquo;).</p>}
        {check.state === "taken" && check.reason?.includes("real name owned by someone else") && !account && (
          <p className="small" style={{ paddingLeft: 6 }}>Is it yours? Press Continue with QIE Wallet below, in the browser that holds the wallet owning it.</p>
        )}
        {error && <p role="alert" className="notice bad">{error}</p>}
        {owned.length > 0 && (
          <div className="row wrap" style={{ gap: 6, paddingLeft: 6 }} data-testid="owned-names">
            <span className="small strong">Your .qie names:</span>
            {owned.map((n) => (
              <button key={n} type="button" className="pill bg-mint" onClick={() => setHandle(n)}>{n}.qie</button>
            ))}
          </div>
        )}
        {account ? (
          <button type="submit" className="btn primary big block" disabled={!canGo || busy}>
            {busy ? <span className="spinner" aria-hidden="true" /> : <Icon name="check" size={22} stroke={3} />} {busy ? "Making your page…" : "Claim this name"}
          </button>
        ) : (
          <button type="submit" className="btn primary big block" disabled={!canGo}>
            <Icon name="face" size={24} stroke={2.400} /> Claim it with Face ID
          </button>
        )}
        {!account && <WalletButton disabled={busy} busy={busy} onPress={withWallet} />}
        <p className="small muted center">{isWallet ? "Signed in with your wallet. Your money stays in it." : "No password. No seed phrase. No app to install."}</p>
      </form>
      <div className="push" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10, position: "relative" }}>
        {[["1", "Claim a name", "bg-butter"], ["2", "Share your page", "bg-lavender"], ["3", "Get paid at once", "bg-mint"]].map(([n, t, c]) => (
          <div key={n} className={`card flat center ${c}`} style={{ padding: "10px 6px", borderRadius: 18 }}>
            <div className="display" style={{ fontSize: 17 }}>{n}</div>
            <div className="small" style={{ fontSize: 12 }}>{t}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
