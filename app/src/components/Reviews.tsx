"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { Address } from "viem";
import { api } from "@/lib/account";
import { plural, timeAgo } from "@/lib/format";

type Review = { who: string; stars: number; body: string; reply: string; receiptId: number; createdAt: number; mine: boolean };
type Reply = { reviews: Review[]; average: number; count: number };

const Stars = ({ n }: { n: number }) => (
  <span role="img" aria-label={`${n} out of 5 stars`} style={{ letterSpacing: 2, fontSize: 15 }}>
    {"★".repeat(n)}
    <span style={{ opacity: 0.3 }}>{"★".repeat(5 - n)}</span>
  </span>
);

/** Reviews of a product. Each one is tied to a real purchase and links to its receipt. */
export function Reviews({ owner, blockId, canReview, isOwner }: { owner: Address; blockId: string; canReview: boolean; isOwner: boolean }) {
  const [data, setData] = useState<Reply | null>(null);
  const [stars, setStars] = useState(5);
  const [body, setBody] = useState("");
  const [replying, setReplying] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api<Reply>(`/api/reviews?owner=${owner}&block=${blockId}`).then(setData).catch(() => undefined), [owner, blockId]);
  useEffect(() => {
    void load();
  }, [load]);
  const mine = data?.reviews.find((r) => r.mine);
  useEffect(() => {
    if (mine) {
      setStars(mine.stars);
      setBody(mine.body);
    }
  }, [mine?.createdAt]); // eslint-disable-line react-hooks/exhaustive-deps -- fill the form once per saved review

  async function post(payload: object) {
    setError(null);
    try {
      await api("/api/reviews", { method: "POST", body: JSON.stringify(payload) });
      setReplying(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <section className="card stack" style={{ borderRadius: 22, gap: 10 }} aria-label="Reviews">
      <div className="row between">
        <h2 className="strong" style={{ fontSize: 14 }}>{data && data.count > 0 ? `${data.average} out of 5 · ${plural(data.count, "review")}` : "No reviews yet"}</h2>
        <span className="pill bg-mint">only buyers can review</span>
      </div>
      {data?.reviews.map((r) => (
        <div key={r.who} className="stack" style={{ gap: 4 }} data-testid="review">
          <div className="row between">
            <span className="small strong">{r.who} <Stars n={r.stars} /></span>
            <Link href={`/r/${r.receiptId}`} className="small">bought it · {timeAgo(r.createdAt)}</Link>
          </div>
          {r.body && <p style={{ fontSize: 13.5, fontWeight: 700, overflowWrap: "anywhere" }}>{r.body}</p>}
          {r.reply && <p className="pill bg-pink-soft" style={{ alignSelf: "flex-start", whiteSpace: "normal", borderRadius: "4px 14px 14px 14px" }}>Seller: {r.reply}</p>}
          {isOwner && (replying === r.who ? (
            <form className="row" onSubmit={(e) => { e.preventDefault(); void post({ blockId, replyTo: r.who, reply: replyText }); }}>
              <input className="input" aria-label={`Reply to ${r.who}`} value={replyText} maxLength={300} onChange={(e) => setReplyText(e.target.value)} />
              <button type="submit" className="btn small primary">Reply</button>
            </form>
          ) : (
            <button type="button" className="btn small" style={{ alignSelf: "flex-start" }} onClick={() => { setReplying(r.who); setReplyText(r.reply); }}>{r.reply ? "Edit reply" : "Reply"}</button>
          ))}
        </div>
      ))}
      {canReview && (
        <form className="stack" style={{ gap: 8, borderTop: "2.5px dashed color-mix(in srgb, var(--text) 25%, transparent)", paddingTop: 10 }} onSubmit={(e) => { e.preventDefault(); void post({ owner, blockId, stars, body }); }}>
          <span className="label">{mine ? "Your review" : "You bought this. How was it?"}</span>
          <div role="radiogroup" aria-label="Stars" className="row" style={{ gap: 4 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} ${n === 1 ? "star" : "stars"}`} onClick={() => setStars(n)} style={{ width: 44, height: 44, border: 0, background: "transparent", fontSize: 26, color: "var(--text)", opacity: n <= stars ? 1 : 0.28 }}>★</button>
            ))}
          </div>
          <textarea className="textarea" rows={2} aria-label="Your review" value={body} maxLength={600} onChange={(e) => setBody(e.target.value)} placeholder="A few honest words (optional)" />
          <button type="submit" className="btn small primary" style={{ alignSelf: "flex-start" }}>{mine ? "Update my review" : "Post my review"}</button>
        </form>
      )}
      {error && <p role="alert" className="notice bad">{error}</p>}
    </section>
  );
}
