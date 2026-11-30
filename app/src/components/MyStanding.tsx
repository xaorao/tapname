"use client";

import { useEffect, useState } from "react";
import type { Address } from "viem";
import { api, useAccount } from "@/lib/account";
import { LEVELS, type Standing, type Streak } from "@/lib/levels";
import { formatUsd } from "@/lib/price";

type Support = { standing: Standing; streak: Streak; payments: number };

/** The visitor's own level and streak with this person, shown only to them. */
export function MyStanding({ owner, who }: { owner: Address; who: string }) {
  const { account } = useAccount();
  const [s, setS] = useState<Support | null>(null);
  useEffect(() => {
    if (!account || account.wallet.toLowerCase() === owner.toLowerCase()) return setS(null);
    api<{ support: Support | null }>(`/api/support?owner=${owner}`).then((r) => setS(r.support)).catch(() => setS(null));
  }, [account, owner]);
  if (!s) return null;
  const st = s.standing;
  return (
    <section className="card bg-cream stack" style={{ borderRadius: 24, gap: 8 }} aria-label="Your level" data-testid="standing">
      <div className="row between">
        <span className="display" style={{ fontSize: 15 }}>{st.level === 0 ? (st.cents > 0 ? "You are a new supporter" : "Not a supporter yet") : `You are a ${st.name}`}</span>
        <span className="pill bg-mint">Level {st.level} of {LEVELS.length}</span>
      </div>
      <div role="progressbar" aria-valuenow={Math.round(st.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Progress to the next level" style={{ height: 18, borderRadius: 999, background: "#fff", border: "var(--line)", overflow: "hidden" }}>
        <div style={{ width: `${st.progress * 100}%`, height: "100%", background: "var(--pink)", borderRight: st.progress > 0 && st.progress < 1 ? "var(--line)" : undefined }} />
      </div>
      <span className="small">
        {formatUsd(st.cents)} given to {who} so far.
        {st.next ? <> {formatUsd(st.toNext)} more to become a <strong>{st.next.name}</strong>.</> : " This is the highest level."}
      </span>
      {s.streak.alive && (
        <span className="pill bg-butter" style={{ alignSelf: "flex-start" }} data-testid="streak">
          {s.streak.months} {s.streak.months === 1 ? "month" : "months"} in a row{s.streak.frozen ? " (one skipped month forgiven)" : ""}
        </span>
      )}
      <span className="small" style={{ color: "#6b4a63" }}>Support every month to keep your streak. One missed month is forgiven.</span>
    </section>
  );
}
