"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Address } from "viem";
import { api, useAccount } from "@/lib/account";
import { formatUsd } from "@/lib/price";
import { Icon } from "./Icon";

type Reply = {
  gate: { allowed: boolean; why: string; needs?: { clubId: string; tierId: string; tierName: string; price: number }; level?: { level: number; name: string; toGo: number } };
  body?: string;
};

/** The rest of a post for those who may read it, or a plain explanation of how to get in. */
export function PostBody({ owner, slug, blockId, gated }: { owner: Address; slug: string; blockId: string; gated: boolean }) {
  const { account, signIn } = useAccount();
  const [reply, setReply] = useState<Reply | null>(null);

  useEffect(() => {
    if (account === undefined) return;
    api<Reply>(`/api/posts?owner=${owner}&block=${blockId}`).then(setReply).catch(() => setReply(null));
  }, [account, owner, blockId]);

  if (!reply) return <span className="spinner" aria-label="Loading the post" />;
  if (reply.gate.allowed) {
    return (
      <>
        {gated && <span className="pill bg-mint" style={{ alignSelf: "flex-start" }}>{reply.gate.why === "owner" ? "your post, not open to everyone" : reply.gate.why === "supporter" ? "for supporters: you are in" : "for members: you are in"}</span>}
        <div style={{ fontSize: 16, fontWeight: 500, lineHeight: 1.65, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }} data-testid="post-body">{reply.body}</div>
      </>
    );
  }
  const n = reply.gate.needs;
  return (
    <section className="card bg-lavender stack" style={{ borderRadius: 24, gap: 10 }} aria-label="Members only" data-testid="post-locked">
      <div className="row">
        <span className="icon-tile bg-cream"><Icon name="lock" size={18} /></span>
        <span className="display" style={{ fontSize: 16 }}>{reply.gate.level ? "The rest is for supporters" : "The rest is for members"}</span>
      </div>
      {reply.gate.level ? (
        <>
          <p className="small" style={{ fontSize: 13.5 }}>For supporters at level {reply.gate.level.level}, {reply.gate.level.name}, and above. Give {formatUsd(Math.max(100, reply.gate.level.toGo))} more to read it.</p>
          <Link href={`/${slug}/pay?amount=${Math.min(50_000, Math.max(100, reply.gate.level.toGo))}`} className="btn primary block">Send {formatUsd(Math.max(100, reply.gate.level.toGo)).replace(".00", "")} and read it</Link>
          {account === null && <button type="button" className="btn ghost" onClick={() => signIn().catch(() => undefined)}>I already support: sign in</button>}
        </>
      ) : n ? (
        <>
          <p className="small" style={{ fontSize: 13.5 }}>
            {reply.gate.why === "seat-too-low" ? `Your seat does not include this. It needs ${n.tierName} or above.` : `Join as ${n.tierName} or above to read it.`}
          </p>
          <Link href={`/${slug}/pay?block=${n.clubId}&tier=${n.tierId}`} className="btn primary block">Join as {n.tierName}, {formatUsd(n.price).replace(".00", "")} a month</Link>
          {account === null && <button type="button" className="btn ghost" onClick={() => signIn().catch(() => undefined)}>I am already a member: sign in</button>}
        </>
      ) : (
        <p className="small">The club this post belonged to is no longer open.</p>
      )}
    </section>
  );
}
