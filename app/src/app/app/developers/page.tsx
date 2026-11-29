"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AppShell, type Ready, ScreenHeader } from "@/components/AppShell";
import { CopyButton } from "@/components/CopyButton";
import { api } from "@/lib/account";
import { timeAgo } from "@/lib/format";

type Delivery = { id: number; receiptId: number; attempts: number; done: number; status: string; at: number };
type State = { webhook: { url: string; secret: string } | null; deliveries: Delivery[] };

/** For owners who take payments from their own app: a checkout link maker and the webhook settings. */
function Developers({ account }: { account: Ready }) {
  const handle = account.page.handle;
  const [origin, setOrigin] = useState("");
  const [amount, setAmount] = useState("12");
  const [order, setOrder] = useState("A-1001");
  const [state, setState] = useState<State | null>(null);
  const [url, setUrl] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [showSecret, setShowSecret] = useState(false);

  const load = useCallback(
    () =>
      api<State>("/api/developer")
        .then((s) => {
          setState(s);
          setUrl((u) => u || s.webhook?.url || "");
        })
        .catch(() => undefined),
    [],
  );
  useEffect(() => {
    setOrigin(window.location.origin);
    void load();
  }, [load]);

  const cents = Math.round(Number(amount) * 100);
  const validLink = Number.isInteger(cents) && cents >= 50 && cents <= 50_000 && /^[A-Za-z0-9_-]{1,64}$/.test(order);
  const link = `${origin}/${handle}/checkout?amount=${cents}&order=${order}`;

  async function act(payload: object, done: (r: { webhook?: State["webhook"]; status?: string; ok?: boolean }) => string) {
    setBusy(true);
    setMessage(null);
    try {
      const r = await api<{ webhook?: State["webhook"]; status?: string; ok?: boolean }>("/api/developer", { method: "POST", body: JSON.stringify(payload) });
      setMessage({ ok: r.ok !== false, text: done(r) });
      await load();
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <ScreenHeader back="/app/money" jp="かいはつしゃ" title="Developers" />
      <p className="small muted">Take payments from your own app or shop. <Link href="/developers" className="strong">Read the guide</Link>.</p>

      <section className="card stack" style={{ borderRadius: 22, gap: 8 }} aria-label="Checkout link">
        <h2 className="strong" style={{ fontSize: 15 }}>Make a checkout link</h2>
        <div className="row" style={{ alignItems: "flex-end" }}>
          <label className="stack" style={{ gap: 4, width: 110 }}>
            <span className="label">Dollars</span>
            <input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} />
          </label>
          <label className="stack grow" style={{ gap: 4 }}>
            <span className="label">Your order id</span>
            <input className="input" value={order} maxLength={64} onChange={(e) => setOrder(e.target.value.replace(/[^A-Za-z0-9_-]/g, ""))} />
          </label>
        </div>
        {validLink ? (
          <>
            <code className="mono" style={{ fontSize: 12, overflowWrap: "anywhere", background: "#fff", color: "#3B2A3A", border: "var(--line-thin)", borderRadius: 12, padding: 10 }} data-testid="checkout-link">{link}</code>
            <CopyButton text={link} label="Copy the link" />
          </>
        ) : (
          <p className="small" role="status">Give an amount from $0.50 to $500 and an order id.</p>
        )}
      </section>

      <section className="card stack" style={{ borderRadius: 22, gap: 8 }} aria-label="Webhook">
        <h2 className="strong" style={{ fontSize: 15 }}>Webhook</h2>
        <p className="small muted">We send each payment you receive to this address, signed with your secret.</p>
        <label className="stack" style={{ gap: 4 }}>
          <span className="label">Address (https)</span>
          <input className="input" type="url" value={url} maxLength={300} placeholder="https://your-server.example/tapname" onChange={(e) => setUrl(e.target.value)} />
        </label>
        <div className="row wrap">
          <button type="button" className="btn small primary" disabled={busy || url.trim().length < 8} onClick={() => act({ action: "set", url }, () => "Saved. New payments will be sent there.")}>Save</button>
          {state?.webhook && <button type="button" className="btn small" disabled={busy} onClick={() => act({ action: "test" }, (r) => (r.ok ? `Test sent. Your server answered ${r.status}.` : `Test failed: ${r.status}.`))}>Send a test</button>}
          {state?.webhook && <button type="button" className="btn small" disabled={busy} onClick={() => { setUrl(""); void act({ action: "remove" }, () => "Removed. Nothing more will be sent."); }}>Remove</button>}
        </div>
        {message && <p role={message.ok ? "status" : "alert"} className={`notice ${message.ok ? "good" : "bad"}`}>{message.text}</p>}
        {state?.webhook && (
          <div className="stack" style={{ gap: 6 }}>
            <span className="label">Signing secret</span>
            <code className="mono" style={{ fontSize: 12, overflowWrap: "anywhere", background: "#fff", color: "#3B2A3A", border: "var(--line-thin)", borderRadius: 12, padding: 10 }} data-testid="secret">{showSecret ? state.webhook.secret : "whsec_••••••••••••••••"}</code>
            <div className="row wrap">
              <button type="button" className="btn small" onClick={() => setShowSecret(!showSecret)}>{showSecret ? "Hide" : "Show"}</button>
              <CopyButton text={state.webhook.secret} label="Copy the secret" />
            </div>
            <p className="small muted">Keep it on your server. Anyone who has it can pretend to be us to your app.</p>
          </div>
        )}
        {state && state.deliveries.length > 0 && (
          <div className="stack" style={{ gap: 4 }}>
            <span className="label">Recent deliveries</span>
            {state.deliveries.map((d) => (
              <div key={d.id} className="row between" data-testid="delivery">
                <Link href={`/r/${d.receiptId}`} className="small strong">Receipt {d.receiptId}</Link>
                <span className="small">{d.done === 1 ? `delivered (${d.status})` : d.done === 2 ? `gave up (${d.status})` : d.attempts === 0 ? "waiting" : `will retry (${d.status})`} · {timeAgo(d.at)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

export default function DevelopersScreen() {
  return <AppShell tabs={false} needsPage>{(a) => <Developers account={a} />}</AppShell>;
}
