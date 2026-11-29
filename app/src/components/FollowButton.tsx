"use client";

import { useEffect, useState } from "react";
import type { Address } from "viem";
import { api, useAccount } from "@/lib/account";
import { plural } from "@/lib/format";

type State = { following: boolean; followers: number; self: boolean };

/** Follow a page for free. A visitor with no account makes one with their face first; nothing is paid. */
export function FollowButton({ owner, who }: { owner: Address; who: string }) {
  const { account, signUp } = useAccount();
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (account === undefined) return;
    api<State>(`/api/follow?owner=${owner}`).then(setState).catch(() => setState(null));
  }, [account, owner]);
  if (!state) return <div style={{ height: 36 }} aria-hidden="true" />;

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      if (!account) await signUp("Tapname");
      const r = await api<{ following: boolean; followers: number }>("/api/follow", { method: "POST", body: JSON.stringify({ owner, follow: !state!.following }) });
      setState({ ...state!, ...r });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 4, alignItems: "center" }}>
      <div className="row" style={{ gap: 8 }}>
        {!state.self && (
          <button type="button" className={`btn small ${state.following ? "" : "primary"}`} aria-pressed={state.following} disabled={busy} onClick={toggle} aria-label={state.following ? `Stop following ${who}` : `Follow ${who}`}>
            {state.following ? "Following" : "Follow (free)"}
          </button>
        )}
        <span className="small strong" data-testid="followers">{plural(state.followers, "follower")}</span>
      </div>
      {error && <p role="alert" className="small" style={{ color: "var(--bad)" }}>{error}</p>}
    </div>
  );
}
