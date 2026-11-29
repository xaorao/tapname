"use client";

import { useEffect, useState } from "react";
import { type Address, type Hex, encodeFunctionData } from "viem";
import { checkoutAbi } from "@/lib/abi";
import { api } from "@/lib/account";
import { publicClient } from "@/lib/chain";
import { ADDR } from "@/lib/config";
import { shortAddress } from "@/lib/format";
import { type Signer, sendCalls } from "@/lib/send";

type Row = { to: Address; label: string; percent: number };

/**
 * Who else is paid when this is bought: fixed co-payees, and whoever referred the buyer. The terms are written to
 * the checkout contract by the seller's own approval and are paid out inside each buyer's payment.
 */
export function SharesEditor({ signer, refHash }: { signer: Signer; refHash: Hex }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [affiliate, setAffiliate] = useState(0);
  const [who, setWho] = useState("");
  const [percent, setPercent] = useState("20");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    publicClient
      .readContract({ address: ADDR.checkout, abi: checkoutAbi, functionName: "termsOf", args: [signer.wallet, refHash] })
      .then((t) => {
        setAffiliate(t.affiliateBps / 100);
        setRows(t.shares.map((s) => ({ to: s.to, label: shortAddress(s.to), percent: s.bps / 100 })));
      })
      .catch(() => undefined);
  }, [signer.wallet, refHash]);

  const total = affiliate + rows.reduce((n, r) => n + r.percent, 0);

  async function add() {
    setMessage(null);
    const p = Number(percent);
    if (!Number.isFinite(p) || p <= 0 || p > 100) return setMessage({ ok: false, text: "The share is a number from 1 to 100." });
    try {
      const r = await api<{ kind: string; payee?: Address; slug?: string | null }>(`/api/resolve?to=${encodeURIComponent(who.trim())}`);
      if (r.kind === "unknown" || !r.payee) return setMessage({ ok: false, text: "Nobody found with that name." });
      if (r.payee.toLowerCase() === signer.wallet.toLowerCase()) return setMessage({ ok: false, text: "That is you. You already get what is left." });
      if (rows.some((x) => x.to.toLowerCase() === r.payee!.toLowerCase())) return setMessage({ ok: false, text: "They are already on the list." });
      setRows([...rows, { to: r.payee, label: r.slug ?? shortAddress(r.payee), percent: p }]);
      setWho("");
      setDirty(true);
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
  }

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      const data = encodeFunctionData({
        abi: checkoutAbi,
        functionName: "setTerms",
        args: [refHash, Math.round(affiliate * 100), rows.map((r) => ({ to: r.to, bps: Math.round(r.percent * 100) }))],
      });
      await sendCalls(signer, [{ target: ADDR.checkout, value: 0n, data }]);
      setDirty(false);
      setMessage({ ok: true, text: "Saved on the chain. Every sale is shared this way from now on." });
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <fieldset className="card flat stack" style={{ gap: 8, borderRadius: 16, padding: 10 }}>
      <legend className="label" style={{ padding: "0 4px" }}>Share each sale</legend>
      {rows.map((r) => (
        <div key={r.to} className="row between" data-testid="share-row">
          <span className="small strong">{r.label} gets {r.percent}%</span>
          <button type="button" className="btn small" onClick={() => { setRows(rows.filter((x) => x.to !== r.to)); setDirty(true); }}>Remove</button>
        </div>
      ))}
      {rows.length < 5 && (
        <div className="row">
          <input className="input grow" aria-label="Share with (a name or address)" placeholder="A name or 0x address" value={who} onChange={(e) => setWho(e.target.value)} autoCapitalize="none" spellCheck={false} />
          <input className="input" style={{ width: 64 }} inputMode="numeric" aria-label="Their share in percent" value={percent} onChange={(e) => setPercent(e.target.value.replace(/[^0-9.]/g, ""))} />
          <button type="button" className="btn small" disabled={who.trim().length < 3} onClick={add}>Add</button>
        </div>
      )}
      <label className="row small" style={{ gap: 8 }}>
        Pay whoever sends a buyer
        <input className="input" style={{ width: 64 }} inputMode="numeric" aria-label="Affiliate share in percent" value={affiliate || ""} onChange={(e) => { setAffiliate(Math.min(100, Number(e.target.value.replace(/[^0-9.]/g, "")) || 0)); setDirty(true); }} />
        %
      </label>
      <p className="small muted">You keep {Math.max(0, 100 - total)}% of each sale after the 1% fee. Shares are paid in the same payment, by the checkout itself.</p>
      {total > 100 && <p className="notice bad" role="alert">The shares add up to more than 100%.</p>}
      <button type="button" className="btn small primary" style={{ alignSelf: "flex-start" }} disabled={busy || !dirty || total > 100} onClick={save}>{busy ? "Saving…" : "Save shares on the chain"}</button>
      {message && <p className={`notice ${message.ok ? "good" : "bad"}`} role={message.ok ? "status" : "alert"}>{message.text}</p>}
    </fieldset>
  );
}
