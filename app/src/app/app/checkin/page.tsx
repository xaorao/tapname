"use client";

import { useState } from "react";
import { AppShell, ScreenHeader } from "@/components/AppShell";
import { Mochi } from "@/components/Mochi";
import { api } from "@/lib/account";

type Result = { ok: boolean; guest: string; message: string; already?: boolean; reward?: boolean };

/** The door: the organiser pastes or types a guest's ticket code and is told at once whether to let them in. */
function CheckIn() {
  const [code, setCode] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function check() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await api<Result>("/api/events", { method: "POST", body: JSON.stringify({ action: "checkin", code }) }));
      setCode("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <ScreenHeader back="/app" jp="うけつけ" title="Tickets and stamp cards" />
      <p className="small muted">Scan a guest&apos;s ticket or a buyer&apos;s full stamp card with your phone&apos;s camera app and paste what it reads here, or ask them to send you the code.</p>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void check(); }}>
        <label className="label" htmlFor="code">Ticket or reward code</label>
        <textarea id="code" className="textarea mono" rows={3} value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="none" spellCheck={false} />
        <button type="submit" className="btn primary big block" disabled={busy || code.trim().length < 20}>{busy ? "Checking…" : "Check this code"}</button>
      </form>
      {error && <p role="alert" className="notice bad">{error}</p>}
      {result && (
        <div className={`card ${result.ok ? "bg-mint" : "bg-butter"} row`} style={{ borderRadius: 24 }} role="status" data-testid="checkin-result">
          <Mochi mood={result.ok ? "joy" : "worried"} size={64} />
          <div className="stack" style={{ gap: 2 }}>
            <span className="display" style={{ fontSize: 17 }}>{result.ok ? (result.reward ? "Give the reward" : "Let them in") : result.already ? "Already used" : "Not valid"}</span>
            <span className="small" style={{ fontSize: 13.5 }}>{result.message}</span>
          </div>
        </div>
      )}
    </>
  );
}

export default function CheckInPage() {
  return <AppShell tabs={false} needsPage>{() => <CheckIn />}</AppShell>;
}
