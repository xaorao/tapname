"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, useAccount } from "@/lib/account";

/** Joins the group named by an invite link. A visitor with no account makes one with their face first. */
export function JoinGroup({ id, secret }: { id: string; secret: string }) {
  const { account, signUp, signIn } = useAccount();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nick, setNick] = useState("");

  async function join(existing: boolean) {
    setBusy(true);
    setError(null);
    try {
      if (!account) await (existing ? signIn() : signUp("Tapname"));
      await api("/api/groups", { method: "POST", body: JSON.stringify({ action: "join", id, secret, nick }) });
      router.push(`/app/groups/${id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 8, width: "100%" }}>
      <label className="stack" style={{ gap: 4, textAlign: "left" }}>
        <span className="label">Your name in this group</span>
        <input className="input" value={nick} maxLength={20} placeholder="Bob" onChange={(e) => setNick(e.target.value.replace(/[<>"]/g, ""))} />
      </label>
      {error && <p role="alert" className="notice bad">{error}</p>}
      <button type="button" className="btn primary big block" disabled={busy || account === undefined} onClick={() => join(false)}>{busy ? "One moment…" : account ? "Join the group" : "Join with Face ID"}</button>
      {account === null && <button type="button" className="btn ghost" disabled={busy} onClick={() => join(true)}>I already have an account</button>}
    </div>
  );
}
