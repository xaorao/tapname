"use client";

import Link from "next/link";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import type { Address } from "viem";
import { api, useAccount } from "@/lib/account";
import type { StampsBlock } from "@/lib/blocks";
import { formatUsd } from "@/lib/price";
import { CopyButton } from "./CopyButton";
import { refuse } from "@/lib/refuse";

type Card = { onCard: number; need: number; ready: boolean; code: string | null };

/** A stamp card on a page. Everyone sees the offer; a signed-in buyer sees their own stamps and, when full, the reward code. */
export function StampCard({ owner, slug, block, preview }: { owner: Address; slug: string; block: StampsBlock; preview: boolean }) {
  const { account } = useAccount();
  const [card, setCard] = useState<Card | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    if (preview || !account) return setCard(null);
    api<{ card: Card | null; owner: boolean }>(`/api/stamps?owner=${owner}&block=${block.id}`)
      .then((r) => {
        setCard(r.card);
        setIsOwner(r.owner && !r.card);
      })
      .catch(() => setCard(null));
  }, [account, owner, block.id, preview]);
  useEffect(() => {
    if (!card?.code) return setQr(null);
    QRCode.toString(card.code, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#3B2A3A", light: "#FFFFFF" } }).then(setQr).catch(() => setQr(null));
  }, [card?.code]);

  const have = card?.onCard ?? 0;
  const price = formatUsd(block.per).replace(".00", "");
  return (
    <section className="card bg-butter-soft stack" style={{ borderRadius: 24, gap: 10, padding: 16 }} aria-label={block.title} data-testid="stamp-card">
      <div className="row between">
        <span className="display" style={{ fontSize: 16, overflowWrap: "anywhere" }}>{block.title}</span>
        <span className="pill bg-butter">{have} of {block.need}</span>
      </div>
      <div className="row wrap" style={{ gap: 6 }} role="img" aria-label={`${have} of ${block.need} stamps`}>
        {Array.from({ length: block.need }, (_, i) => (
          <span key={i} data-filled={i < have} style={{ width: 30, height: 30, borderRadius: "50%", border: "var(--line-thin)", background: i < have ? "var(--pink)" : "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 14, color: "var(--on-pastel)" }}>{i < have ? "★" : ""}</span>
        ))}
      </div>
      <span className="small" style={{ fontSize: 13.5 }}>Every payment of {price} or more is a stamp. {block.need} stamps: <strong>{block.reward}</strong>.</span>
      {card?.ready && card.code ? (
        <div className="stack" style={{ gap: 8, alignItems: "center" }} data-testid="stamp-reward">
          <span className="display" style={{ fontSize: 15 }}>Your card is full!</span>
          {qr && <div role="img" aria-label="Your reward code, to show the seller" style={{ width: 170, height: 170, background: "#fff", border: "var(--line)", borderRadius: 16, overflow: "hidden" }} dangerouslySetInnerHTML={{ __html: qr }} />}
          <span className="small">Show this to get: {block.reward}. It works once.</span>
          <CopyButton text={card.code} label="Copy reward code" />
        </div>
      ) : isOwner ? (
        <Link href="/app/checkin" className="btn small" style={{ alignSelf: "flex-start" }}>Exchange a full card</Link>
      ) : (
        <Link href={preview ? "#" : `/${slug}/pay?amount=${block.per}`} className="btn small primary" style={{ alignSelf: "flex-start" }}>Pay {price} and get a stamp</Link>
      )}
      {!account && !preview && <span className="small muted" style={{ fontSize: 12 }}>Sign in to see your stamps.</span>}
    </section>
  );
}

export function StampsEditor({ block, onChange }: { block: StampsBlock; onChange: (c: Partial<StampsBlock>) => void }) {
  return (
    <>
      <div className="row" style={{ alignItems: "flex-end" }}>
        <label className="stack" style={{ gap: 4, width: 130 }}>
          <span className="label">A stamp for every ($)</span>
          <input className="input" inputMode="decimal" aria-label="Dollars for one stamp" defaultValue={block.per / 100}
            onBlur={(e) => {
              const v = Math.round(Number(e.target.value) * 100);
              if (Number.isFinite(v) && v >= 50 && v <= 50_000) onChange({ per: v });
              else refuse(e.target, String(block.per / 100), "Type an amount from $0.50 to $500.");
            }} />
        </label>
        <label className="stack grow" style={{ gap: 4 }}>
          <span className="label">Stamps to fill the card (2 to 20)</span>
          <input className="input" inputMode="numeric" aria-label="Stamps to fill the card" defaultValue={block.need}
            onBlur={(e) => {
              const v = Number(e.target.value);
              if (Number.isInteger(v) && v >= 2 && v <= 20) onChange({ need: v });
              else refuse(e.target, String(block.need), "A card holds from 2 to 20 stamps.");
            }} />
        </label>
      </div>
      <label className="stack" style={{ gap: 4 }}>
        <span className="label">What a full card gets</span>
        <input className="input" aria-label="Reward for a full card" value={block.reward} maxLength={80} onChange={(e) => onChange({ reward: e.target.value })} />
      </label>
      <Link href="/app/checkin" className="btn small" style={{ alignSelf: "flex-start" }}>Exchange a full card</Link>
    </>
  );
}
