"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { type Address, encodeFunctionData } from "viem";
import { campaignsAbi } from "@/lib/abi";
import { api, type Account, useAccount } from "@/lib/account";
import { type CampaignBlock, blockRef } from "@/lib/blocks";
import { ADDR } from "@/lib/config";
import { plural } from "@/lib/format";
import { centsToWei, formatQie, formatUsd, getPrice, weiToCents } from "@/lib/price";
import { SendError, sendCalls } from "@/lib/send";
import { LocalTime } from "./LocalTime";
import { refuse } from "@/lib/refuse";

type View = {
  id: number;
  goal: string;
  raised: string;
  backers: number;
  endsAt: number;
  outcome: "funding" | "succeeded" | "failed";
  cancelled: boolean;
  mine: { amount: string; state: "open" | "settled" | "refunded"; receiptId: number | null; reward: string | null } | null;
  list: { who: string; amount: string; state: "open" | "settled" | "refunded"; reward: string | null }[];
  rewards: { amount: number; title: string; limit: number; taken: number; full: boolean }[];
  waiting: number;
};
type Reply = { campaign: View | null; owner: boolean };

const MAX_DAYS = 90;
const iso = (unix: number) => new Date(unix * 1000).toISOString();

function useCampaign(owner: Address, blockId: string, enabled = true) {
  const [reply, setReply] = useState<Reply | null>(null);
  const load = useCallback(() => api<Reply>(`/api/campaigns?owner=${owner}&block=${blockId}`).then(setReply).catch(() => undefined), [owner, blockId]);
  useEffect(() => {
    if (enabled) void load();
  }, [load, enabled]);
  return { reply, load };
}

/** The owner's side: set the goal and end, start the campaign on the chain, or cancel it and refund everyone. */
export function CampaignEditor({ owner, signer, block, onChange, beforeSave }: { owner: Address; signer: Account; block: CampaignBlock; onChange: (c: Partial<CampaignBlock>) => void; beforeSave: () => Promise<void> }) {
  const { reply, load } = useCampaign(owner, block.id, false);
  const [busy, setBusy] = useState<string | null>(null);
  // A block that was just added is saved to the page first, so asking about its campaign has something to find.
  useEffect(() => {
    void beforeSave().then(load, load);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per block
  }, [block.id]);
  const [error, setError] = useState<string | null>(null);
  const c = reply?.campaign ?? null;
  const end = new Date(block.endsAt);
  const local = new Date(end.getTime() - end.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

  const setReward = (i: number, c: Partial<CampaignBlock["rewards"][number]>) => onChange({ rewards: block.rewards.map((r, k) => (k === i ? { ...r, ...c } : r)) });

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(e instanceof SendError || e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  }

  const start = () =>
    run("Starting…", async () => {
      const endsAt = Math.floor(Date.parse(block.endsAt) / 1000);
      const now = Math.floor(Date.now() / 1000);
      if (endsAt <= now + 5) throw new Error("Choose an end time in the future.");
      if (endsAt > now + MAX_DAYS * 86_400) throw new Error(`A campaign can run for at most ${MAX_DAYS} days.`);
      await beforeSave();
      const goal = centsToWei(block.goal, await getPrice());
      await sendCalls(signer, [{ target: ADDR.campaigns, value: 0n, data: encodeFunctionData({ abi: campaignsAbi, functionName: "create", args: [goal, endsAt, blockRef(owner, block.id)] }) }]);
    });
  const cancel = () =>
    run("Cancelling…", async () => {
      await sendCalls(signer, [{ target: ADDR.campaigns, value: 0n, data: encodeFunctionData({ abi: campaignsAbi, functionName: "cancel", args: [BigInt(c!.id)] }) }]);
    });

  return (
    <>
      <label className="stack" style={{ gap: 4 }}>
        <span className="label">What the money is for</span>
        <textarea className="textarea" rows={3} value={block.body} maxLength={600} onChange={(e) => onChange({ body: e.target.value })} />
      </label>
      {c ? (
        <div className="notice stack" style={{ gap: 6 }} data-testid="campaign-started">
          <span className="strong">
            {c.outcome === "funding" ? "Running" : c.outcome === "succeeded" ? "Funded" : c.cancelled ? "Cancelled" : "Goal missed"}: {formatQie(BigInt(c.raised))} of {formatQie(BigInt(c.goal))} QIE from {plural(c.backers, "backer")}
          </span>
          <span className="small">Ends <LocalTime iso={iso(c.endsAt)} />. The goal and the end time are fixed on the chain and cannot be changed.</span>
          {c.outcome === "funding" && (
            <button type="button" className="btn small" style={{ alignSelf: "flex-start" }} disabled={!!busy} onClick={cancel}>{busy ?? "Cancel and refund everyone"}</button>
          )}
        </div>
      ) : (
        <>
          <div className="row" style={{ alignItems: "flex-end" }}>
            <label className="stack" style={{ gap: 4, width: 130 }}>
              <span className="label">Goal ($)</span>
              <input className="input" inputMode="decimal" aria-label="Goal in dollars" defaultValue={block.goal / 100}
                onBlur={(e) => {
                  const v = Math.round(Number(e.target.value) * 100);
                  if (Number.isFinite(v) && v >= 500 && v <= 10_000_000) onChange({ goal: v });
                  else refuse(e.target, String(block.goal / 100), "A goal is from $5 to $100,000.");
                }} />
            </label>
            <label className="stack grow" style={{ gap: 4 }}>
              <span className="label">Ends (your local time)</span>
              <input className="input" type="datetime-local" aria-label="Campaign end" value={local}
                onChange={(e) => {
                  const t = new Date(e.target.value);
                  if (Number.isNaN(t.getTime())) return;
                  t.setSeconds(0, 0);
                  onChange({ endsAt: t.toISOString() });
                }} />
            </label>
          </div>
          <p className="small muted">All or nothing: if the goal is not reached by the end, every backer gets everything back automatically. Once started, the goal and end cannot be changed.</p>
          <button type="button" className="btn small primary" style={{ alignSelf: "flex-start" }} disabled={!!busy || !reply} onClick={start}>{busy ?? "Start the campaign"}</button>
        </>
      )}
      <fieldset className="stack" style={{ gap: 6, border: 0, padding: 0, margin: 0 }}>
        <legend className="label">Rewards (optional): what a backer gets for pledging an amount or more</legend>
        {block.rewards.map((r, i) => (
          <div key={i} className="row" style={{ alignItems: "flex-end", gap: 6 }}>
            <label className="stack" style={{ gap: 2, width: 70 }}>
              <span className="small muted">$</span>
              <input className="input" inputMode="decimal" aria-label={`Reward ${i + 1} dollars`} defaultValue={r.amount / 100}
                onBlur={(e) => {
                  const v = Math.round(Number(e.target.value) * 100);
                  if (Number.isFinite(v) && v >= 50 && v <= 50_000) setReward(i, { amount: v });
                  else refuse(e.target, String(r.amount / 100), "Type an amount from $0.50 to $500.");
                }} />
            </label>
            <label className="stack grow" style={{ gap: 2 }}>
              <span className="small muted">What they get</span>
              <input className="input" aria-label={`Reward ${i + 1} title`} value={r.title} maxLength={60} onChange={(e) => setReward(i, { title: e.target.value })} />
            </label>
            <label className="stack" style={{ gap: 2, width: 64 }}>
              <span className="small muted">Only</span>
              <input className="input" inputMode="numeric" aria-label={`Reward ${i + 1} limit`} value={r.limit || ""} placeholder="any" onChange={(e) => setReward(i, { limit: Math.min(100_000, Number(e.target.value.replace(/\D/g, "")) || 0) })} />
            </label>
            <button type="button" className="btn small" aria-label={`Remove reward ${i + 1}`} onClick={() => onChange({ rewards: block.rewards.filter((_, k) => k !== i) })}>×</button>
          </div>
        ))}
        {block.rewards.length < 4 && (
          <button type="button" className="btn small dashed" style={{ alignSelf: "flex-start" }} onClick={() => onChange({ rewards: [...block.rewards, { amount: [500, 1500, 5000, 10_000][block.rewards.length], title: "A thank-you sticker", limit: 0 }] })}>Add a reward</button>
        )}
      </fieldset>
      {error && <p role="alert" className="notice bad">{error}</p>}
    </>
  );
}

/** The public side: progress, time left, the outcome, the visitor's own pledge and the list of backers. */
export function CampaignPanel({ owner, slug, who, block, usdE8 }: { owner: Address; slug: string; who: string; block: CampaignBlock; usdE8: string | null }) {
  const { account } = useAccount();
  const { reply, load } = useCampaign(owner, block.id, account !== undefined);
  const c = reply?.campaign ?? null;
  // While pledges are being sent on or back, look again every few seconds until none are waiting.
  useEffect(() => {
    if (!c || (c.outcome === "funding" ? c.endsAt * 1000 - Date.now() > 120_000 : c.waiting === 0)) return;
    const t = setInterval(() => void load(), 3000);
    return () => clearInterval(t);
  }, [c, load]);

  if (!reply) return <p className="small muted center">Loading…</p>;
  if (!c) {
    return reply.owner ? (
      <p className="notice center">You have not started this campaign yet. <Link href="/app" className="strong">Open it in your page editor</Link> and press &ldquo;Start the campaign&rdquo;.</p>
    ) : (
      <p className="notice center">This campaign has not started yet. Check back soon.</p>
    );
  }
  const price = usdE8 ? { usdE8: BigInt(usdE8), source: "feed" as const, feedAge: 0 } : null;
  const usd = (wei: string) => (price ? ` (about ${formatUsd(weiToCents(BigInt(wei), price))})` : "");
  const pct = Math.min(100, Number((BigInt(c.raised) * 1000n) / BigInt(c.goal)) / 10);
  const qie = (wei: string) => `${formatQie(BigInt(wei))} QIE`;

  return (
    <>
      <section className="card bg-cream stack" style={{ borderRadius: 26, gap: 8 }} aria-label="Progress" data-testid="campaign" data-outcome={c.outcome}>
        <div className="row between">
          <span className="display" style={{ fontSize: 20 }} data-testid="raised">{qie(c.raised)}</span>
          <span className="pill bg-butter">{Math.floor(pct)}%</span>
        </div>
        <div role="progressbar" aria-valuenow={Math.floor(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Pledged toward the goal" style={{ height: 22, borderRadius: 999, background: "#fff", border: "var(--line)", overflow: "hidden" }}>
          <div style={{ width: `${pct}%`, height: "100%", background: c.outcome === "failed" ? "var(--butter)" : "var(--mint)", borderRight: pct > 0 && pct < 100 ? "var(--line)" : undefined }} />
        </div>
        <span className="small strong">pledged of {qie(c.goal)}{usd(c.goal)} by {plural(c.backers, "backer")}</span>
        <span className="small" data-testid="state">
          {c.outcome === "funding" && <>Ends <LocalTime iso={iso(c.endsAt)} long />. All or nothing: if the goal is missed, every pledge goes back.</>}
          {c.outcome === "succeeded" && <>Funded! {c.waiting > 0 ? `Sending the pledges to ${who}…` : `Every pledge has reached ${who}.`}</>}
          {c.outcome === "failed" && <>{c.cancelled ? `${who} cancelled this campaign.` : "The goal was not reached."} {c.waiting > 0 ? "Sending every pledge back…" : "Every pledge has been sent back."}</>}
        </span>
      </section>

      {c.mine && (
        <section className={`card ${c.mine.state === "refunded" ? "bg-butter" : "bg-mint"} stack`} style={{ borderRadius: 22, gap: 4 }} aria-label="Your pledge" data-testid="my-pledge" data-state={c.mine.state}>
          <span className="display" style={{ fontSize: 16 }}>
            {c.mine.state === "open" ? `You pledged ${qie(c.mine.amount)}` : c.mine.state === "settled" ? `Your ${qie(c.mine.amount)} reached ${who}` : `Your ${qie(c.mine.amount)} came back to you`}
          </span>
          <span className="small">
            {c.mine.state === "open" && (c.outcome === "funding" ? "It is held by a contract with no owner until the end. It can only go to the creator or back to you." : "It is on its way.")}
            {c.mine.state === "settled" && c.mine.receiptId && <Link href={`/r/${c.mine.receiptId}`} className="strong">See your receipt</Link>}
            {c.mine.state === "refunded" && "All of it, with no fee."}
          </span>
          {c.mine.reward && c.mine.state !== "refunded" && <span className="pill bg-butter" style={{ alignSelf: "flex-start", whiteSpace: "normal" }} data-testid="my-reward">Your reward: {c.mine.reward}</span>}
        </section>
      )}

      {c.rewards.length > 0 && (
        <section className="stack" style={{ gap: 8 }} aria-label="Rewards">
          {c.rewards.map((r) => {
            const inner = (
              <>
                <span className="stack grow" style={{ gap: 0, minWidth: 0 }}>
                  <span className="strong" style={{ fontSize: 15, overflowWrap: "anywhere" }}>{r.title}</span>
                  <span className="small muted" style={{ fontSize: 12 }}>pledge {formatUsd(r.amount).replace(".00", "")} or more · {r.limit > 0 ? (r.full ? "all gone" : `${r.limit - r.taken} of ${r.limit} left`) : plural(r.taken, "backer")}</span>
                </span>
                <span className="display" style={{ fontSize: 16 }}>{formatUsd(r.amount).replace(".00", "")}</span>
              </>
            );
            const style = { textDecoration: "none", borderRadius: 18, padding: "10px 14px" } as const;
            return c.outcome === "funding" && !reply.owner && !r.full ? (
              <Link key={r.title + r.amount} href={`/${slug}/fund/${block.id}/pledge?amount=${r.amount}`} className="card row" style={{ ...style, boxShadow: "0 4px 0 var(--ink)" }} data-testid="reward" data-full="false">{inner}</Link>
            ) : (
              <div key={r.title + r.amount} className="card flat row" style={{ ...style, opacity: r.full ? 0.65 : 1 }} data-testid="reward" data-full={r.full}>{inner}</div>
            );
          })}
        </section>
      )}
      {c.outcome === "funding" && !reply.owner && c.rewards.length === 0 && (
        <div className="stack" style={{ gap: 8 }}>
          <div role="group" aria-label="Pledge an amount" style={{ display: "grid", gridTemplateColumns: `repeat(${block.amounts.length}, minmax(0, 1fr))`, gap: 8 }}>
            {block.amounts.map((a, i) => (
              <Link key={a} href={`/${slug}/fund/${block.id}/pledge?amount=${a}`} className={`btn ${["butter", "primary", "mint", ""][i % 4]}`} style={{ padding: 0 }}>{formatUsd(a).replace(".00", "")}</Link>
            ))}
          </div>
          <p className="small muted center">{c.mine ? "Pledge more any time before the end." : "Pick an amount to pledge."}</p>
        </div>
      )}

      <section className="card stack" style={{ borderRadius: 22, gap: 6 }} aria-label="Backers">
        <h2 className="strong" style={{ fontSize: 14 }}>Backers</h2>
        {c.list.length === 0 && <p className="small muted">Nobody yet. Be the first.</p>}
        {c.list.map((p) => (
          <div key={p.who} className="row between" data-testid="backer">
            <span className="small strong">{p.who}</span>
            <span className="small" style={{ textAlign: "right" }}>{qie(p.amount)}{p.state === "settled" ? " · sent" : p.state === "refunded" ? " · returned" : ""}{reply.owner && p.reward && p.state !== "refunded" ? ` · ${p.reward}` : ""}</span>
          </div>
        ))}
      </section>
      <p className="small muted">
        Limits, said plainly: a creator could pledge to their own campaign from another account to reach the goal, and reaching the goal does not promise delivery.
        Every pledge is public on the chain.
      </p>
    </>
  );
}
