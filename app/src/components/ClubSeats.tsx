"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Address } from "viem";
import { api, useAccount } from "@/lib/account";
import type { Tier } from "@/lib/blocks";
import { daysLeft } from "@/lib/membership";
import { formatUsd } from "@/lib/price";
import { plural } from "@/lib/format";

type Reply = { signedIn: boolean; owner: boolean; membership: { tierId: string; tierIndex: number; tierName: string; until: number; trial?: boolean } | null; taken: Record<string, number> };
const TINT = ["bg-mint", "bg-pink-soft", "bg-lavender"];

/** The seats of a club, with the visitor's own seat marked and how long it still runs. */
export function ClubSeats({ owner, slug, clubId, tiers, trialDays }: { owner: Address; slug: string; clubId: string; tiers: Tier[]; trialDays: number }) {
  const { account, signIn, signUp } = useAccount();
  const [error, setError] = useState<string | null>(null);
  const [reply, setReply] = useState<Reply | null>(null);
  const [picked, setPicked] = useState(tiers[Math.min(1, tiers.length - 1)].id);

  useEffect(() => {
    if (account === undefined) return;
    api<Reply>(`/api/club?owner=${owner}&block=${clubId}`).then(setReply).catch(() => setError("The seats could not be checked just now. Reload the page to try again."));
  }, [account, owner, clubId]);

  async function trial() {
    setError(null);
    try {
      if (!account) await signUp("Tapname");
      await api("/api/club/trial", { method: "POST", body: JSON.stringify({ owner, blockId: clubId }) });
      setReply(await api<Reply>(`/api/club?owner=${owner}&block=${clubId}`));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  // Until the seats are counted, nothing is offered: a full seat must never look open, and a trial already used must
  // never look available, even for a moment.
  const checking = reply === null;
  const full = (t: Tier) => t.limit > 0 && (reply?.taken[t.id] ?? 0) >= t.limit;
  const m = reply?.membership ?? null;
  const left = m ? daysLeft(m.until, Math.floor(Date.now() / 1000)) : 0;
  const chosen = tiers.find((t) => t.id === picked) ?? tiers[0];

  return (
    <>
      {m && (
        <p className="notice good" role="status" data-testid="membership">
          {m.trial ? "You are on a free trial: " : "You are a member: "}<strong>{m.tierName}</strong>, for {left} more {left === 1 ? "day" : "days"}. {m.trial ? "Join to stay after it ends." : "Pay again any time to add another month."}
        </p>
      )}
      {reply?.owner && <p className="notice">This is your club. <Link href="/app/members" className="strong">See your members</Link></p>}
      <div role="radiogroup" aria-label="Seat" className="stack">
        {tiers.map((t, i) => {
          const on = t.id === picked;
          return (
            <button key={t.id} type="button" role="radio" aria-checked={on} onClick={() => setPicked(t.id)} className={`card ${TINT[i % 3]} stack`} style={{ borderRadius: 24, gap: 6, textAlign: "left", border: on ? "3.5px solid var(--ink)" : "var(--line)", boxShadow: on ? "0 7px 0 var(--ink)" : "var(--drop-sm)" }}>
              <span className="row between" style={{ width: "100%" }}>
                <span className="display" style={{ fontSize: 17 }}>{t.name}</span>
                <span className="display" style={{ fontSize: 20 }}>{formatUsd(t.price).replace(".00", "")}<span className="small"> / month</span></span>
              </span>
              {t.perks && <span style={{ fontSize: 13, fontWeight: 700, overflowWrap: "anywhere" }}>{t.perks}</span>}
              {i > 0 && <span className="small">Includes everything in {tiers[i - 1].name}.</span>}
              {t.limit > 0 && <span className="small strong">{checking ? "Counting seats…" : full(t) ? "Full for now" : `${t.limit - (reply?.taken[t.id] ?? 0)} of ${plural(t.limit, "seat")} left`}</span>}
              {m?.tierId === t.id && <span className="pill" style={{ alignSelf: "flex-start" }}>your seat</span>}
            </button>
          );
        })}
      </div>
      <p className="notice">You pay for a month at a time and approve each payment yourself. Nothing is taken on its own, and you can simply stop.</p>
      <div className="stack push" style={{ gap: 8 }}>
        {error && <p role="alert" className="notice bad">{error}</p>}
        {checking ? (
          <button type="button" className="btn primary big block" disabled data-testid="club-checking">{error ? "Seats not checked" : "Checking the seats…"}</button>
        ) : full(chosen) && m?.tierId !== chosen.id ? (
          <p className="notice warn">{chosen.name} is full for now. A seat opens when a member&apos;s month runs out.</p>
        ) : (
          <Link href={`/${slug}/pay?block=${clubId}&tier=${chosen.id}`} className="btn primary big block">
            {m?.tierId === chosen.id && !m.trial ? `Add a month as ${chosen.name}` : `Join as ${chosen.name}, ${formatUsd(chosen.price).replace(".00", "")}`}
          </Link>
        )}
        {trialDays > 0 && !checking && !m && !reply.owner && (
          <button type="button" className="btn block" onClick={trial}>Try {tiers[0].name} free for {plural(trialDays, "day")}</button>
        )}
        {account === null && <button type="button" className="btn ghost" onClick={() => signIn().catch(() => undefined)}>I am already a member: sign in</button>}
      </div>
    </>
  );
}
