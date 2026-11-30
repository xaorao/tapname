"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/account";

/** Saying no to a money request, so the person who asked knows rather than waiting. Asks once before doing it. */
export function DeclineRequest({ id, who }: { id: string; who: string }) {
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function decline() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/requests", { method: "POST", body: JSON.stringify({ action: "decline", id }) });
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="stack center" style={{ gap: 6, padding: "4px 16px 20px", maxWidth: 460, margin: "0 auto", width: "100%" }}>
      {error && <p className="notice bad" role="alert">{error}</p>}
      {!sure ? (
        <button type="button" className="btn ghost" onClick={() => setSure(true)}>I will not pay this</button>
      ) : (
        <div className="card flat stack" style={{ borderRadius: 20, gap: 8 }} role="group" aria-label="Decline this request">
          <p className="small strong">{who} will see that you declined. Nothing is paid.</p>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn grow" onClick={() => setSure(false)} disabled={busy}>Keep it open</button>
            <button type="button" className="btn primary grow" onClick={decline} disabled={busy}>{busy ? "Declining…" : "Decline"}</button>
          </div>
        </div>
      )}
    </div>
  );
}
