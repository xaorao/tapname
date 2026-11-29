"use client";

import { useEffect, useState } from "react";
import { api, useAccount } from "@/lib/account";

type State = { giftable: boolean; mine: boolean; givenTo: string | null; title: string | null };

/** On a receipt for a product or a course: the buyer can give what they bought to someone else, once. */
export function GiftBox({ receiptId }: { receiptId: number }) {
  const { account } = useAccount();
  const [s, setS] = useState<State | null>(null);
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!account) return setS(null);
    api<State>(`/api/gifts?receipt=${receiptId}`).then(setS).catch(() => setS(null));
  }, [account, receiptId]);
  if (!s || !s.mine) return null;

  if (s.givenTo) {
    return <p className="notice good" style={{ width: "100%" }} role="status" data-testid="gift-done">You gave &ldquo;{s.title}&rdquo; to {s.givenTo}. It opens for them now, not for you.</p>;
  }
  if (!s.giftable) return null;

  async function give() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ to: string }>("/api/gifts", { method: "POST", body: JSON.stringify({ receiptId, to }) });
      setS({ ...s!, giftable: false, givenTo: r.to });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card stack" style={{ width: "100%", borderRadius: 22, gap: 8 }} aria-label="Give it as a gift">
      {!open ? (
        <button type="button" className="btn small" style={{ alignSelf: "flex-start" }} onClick={() => setOpen(true)}>Is this a gift? Give it to someone</button>
      ) : (
        <form className="stack" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); void give(); }}>
          <label className="stack" style={{ gap: 4 }}>
            <span className="label">Who is &ldquo;{s.title}&rdquo; for?</span>
            <input className="input" value={to} onChange={(e) => setTo(e.target.value)} placeholder="their name, or 0x address" autoCapitalize="none" autoComplete="off" spellCheck={false} />
          </label>
          <p className="small">It will open for them and stop opening for you. This cannot be undone.</p>
          {error && <p role="alert" className="notice bad">{error}</p>}
          <button type="submit" className="btn small primary" style={{ alignSelf: "flex-start" }} disabled={busy || to.trim().length === 0}>{busy ? "Giving…" : "Give it"}</button>
        </form>
      )}
    </section>
  );
}
