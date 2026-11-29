"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { Address } from "viem";
import { api, useAccount } from "@/lib/account";
import type { BoardBlock, ClubBlock } from "@/lib/blocks";
import { timeAgo } from "@/lib/format";
import { LEVELS } from "@/lib/levels";
import { formatUsd } from "@/lib/price";
import { Icon } from "./Icon";

type Gate = { allowed: boolean; why: string; needs?: { clubId: string; tierId: string; tierName: string; price: number }; level?: { level: number; name: string; toGo: number } };
type Message = { id: number; who: string; mine: boolean; byOwner: boolean; body: string; at: number };
type Thread = Message & { pinned: boolean; replies: Message[] };
type View = { gate: Gate; owner: boolean; signedIn: boolean; threads: Thread[] };

export function BoardEditor({ block, clubs, onChange }: { block: BoardBlock; clubs: ClubBlock[]; onChange: (c: Partial<BoardBlock>) => void }) {
  return (
    <>
      <label className="stack" style={{ gap: 4 }}>
        <span className="label">What this board is for</span>
        <textarea className="textarea" rows={2} value={block.body} maxLength={300} onChange={(e) => onChange({ body: e.target.value })} />
      </label>
      <label className="stack" style={{ gap: 4 }}>
        <span className="label">Who can read and write here</span>
        <select className="input" value={block.audience} onChange={(e) => onChange({ audience: e.target.value })}>
          <option value="">Everyone</option>
          {LEVELS.slice(0, 4).map((l) => <option key={l.level} value={`level:${l.level}`}>Supporters: {l.name} and above (${l.from / 100} given)</option>)}
          {clubs.flatMap((c) => c.tiers.map((t) => <option key={`${c.id}:${t.id}`} value={`${c.id}:${t.id}`}>{c.title}: {t.name} and above</option>))}
        </select>
      </label>
      <p className="small muted">You can pin a message and remove any message. Members can remove their own.</p>
    </>
  );
}

function Compose({ label, button, onSend }: { label: string; button: string; onSend: (text: string) => Promise<void> }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form className="stack" style={{ gap: 6 }} onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      setError(null);
      try {
        await onSend(text);
        setText("");
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setBusy(false);
      }
    }}>
      <textarea className="textarea" rows={2} aria-label={label} placeholder={label} value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} />
      {error && <p role="alert" className="notice bad">{error}</p>}
      <button type="submit" className="btn small primary" style={{ alignSelf: "flex-start" }} disabled={busy || text.trim().length === 0}>{busy ? "Sending…" : button}</button>
    </form>
  );
}

const Bubble = ({ m, children }: { m: Message; children?: React.ReactNode }) => (
  <div className="stack" style={{ gap: 2 }}>
    <span className="small muted" style={{ fontSize: 12 }}>
      <strong style={{ color: "var(--text)" }}>{m.mine ? "You" : m.who}</strong>{m.byOwner ? " · owner" : ""} · {timeAgo(m.at)}
    </span>
    <span style={{ fontSize: 14.5, fontWeight: 600, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{m.body}</span>
    {children}
  </div>
);

/** A board: messages with replies, newest first, pinned ones on top. Closed to whoever it is not for. */
export function Board({ owner, slug, block }: { owner: Address; slug: string; block: BoardBlock }) {
  const { account, signUp, signIn } = useAccount();
  const [v, setV] = useState<View | null>(null);
  const [replyTo, setReplyTo] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api<View>(`/api/board?owner=${owner}&block=${block.id}`).then(setV).catch(() => undefined), [owner, block.id]);
  useEffect(() => {
    if (account !== undefined) void load();
  }, [account, load]);

  const post = async (payload: object) => {
    await api("/api/board", { method: "POST", body: JSON.stringify({ owner, blockId: block.id, ...payload }) });
    await load();
  };
  const act = (payload: object) => post(payload).catch((e: Error) => setError(e.message));

  if (!v) return <p className="small muted center">Loading…</p>;
  if (!v.gate.allowed) {
    const { level, needs } = v.gate;
    return (
      <section className="card bg-lavender stack" style={{ borderRadius: 24, gap: 10 }} aria-label="Closed board" data-testid="board-locked">
        <div className="row">
          <span className="icon-tile bg-cream"><Icon name="lock" size={18} /></span>
          <span className="display" style={{ fontSize: 16 }}>{level ? "This board is for supporters" : "This board is for members"}</span>
        </div>
        {level ? (
          <>
            <p className="small">For supporters at level {level.level}, {level.name}, and above. Give {formatUsd(Math.max(100, level.toGo))} more to come in.</p>
            <Link href={`/${slug}/pay?amount=${Math.min(50_000, Math.max(100, level.toGo))}`} className="btn primary block">Send {formatUsd(Math.max(100, level.toGo)).replace(".00", "")} and come in</Link>
          </>
        ) : needs ? (
          <>
            <p className="small">Join as {needs.tierName} or above to come in.</p>
            <Link href={`/${slug}/pay?block=${needs.clubId}&tier=${needs.tierId}`} className="btn primary block">Join as {needs.tierName}, {formatUsd(needs.price).replace(".00", "")} a month</Link>
          </>
        ) : (
          <p className="small">The club this board belonged to is no longer open.</p>
        )}
        {account === null && <button type="button" className="btn ghost" onClick={() => signIn().catch(() => undefined)}>I am already in: sign in</button>}
      </section>
    );
  }

  return (
    <>
      {v.signedIn ? (
        <Compose label="Write to the board" button="Post" onSend={(text) => post({ action: "write", body: text })} />
      ) : (
        <button type="button" className="btn primary block" onClick={() => signUp("Tapname").catch(() => undefined)}>Join in with Face ID</button>
      )}
      {error && <p role="alert" className="notice bad">{error}</p>}
      <div className="stack" style={{ gap: 10 }}>
        {v.threads.length === 0 && <p className="notice center">Nothing here yet. Say hello.</p>}
        {v.threads.map((t) => (
          <article key={t.id} className={`card ${t.pinned ? "bg-butter-soft" : "flat"} stack`} style={{ borderRadius: 20, gap: 8 }} data-testid="thread">
            {t.pinned && <span className="pill bg-butter" style={{ alignSelf: "flex-start" }}>pinned</span>}
            <Bubble m={t} />
            {t.replies.map((r) => (
              <div key={r.id} style={{ borderLeft: "3px solid color-mix(in srgb, var(--text) 25%, transparent)", paddingLeft: 10 }} data-testid="reply">
                <Bubble m={r}>
                  {(r.mine || v.owner) && <button type="button" className="small strong" style={{ alignSelf: "flex-start", background: "none", border: 0, padding: 0, minHeight: 28, textDecoration: "underline", color: "var(--text)" }} onClick={() => act({ action: "remove", id: r.id })} aria-label={`Remove the reply by ${r.mine ? "you" : r.who}`}>Remove</button>}
                </Bubble>
              </div>
            ))}
            {replyTo === t.id ? (
              <Compose label="Write a reply" button="Send reply" onSend={async (text) => { await post({ action: "write", body: text, parentId: t.id }); setReplyTo(null); }} />
            ) : (
              <div className="row wrap" style={{ gap: 6 }}>
                {v.signedIn && <button type="button" className="btn small" onClick={() => setReplyTo(t.id)}>Reply</button>}
                {v.owner && <button type="button" className="btn small" onClick={() => act({ action: "pin", id: t.id, pinned: !t.pinned })}>{t.pinned ? "Unpin" : "Pin"}</button>}
                {(t.mine || v.owner) && <button type="button" className="btn small" onClick={() => act({ action: "remove", id: t.id })} aria-label={`Remove the message by ${t.mine ? "you" : t.who}`}>Remove</button>}
              </div>
            )}
          </article>
        ))}
      </div>
    </>
  );
}
