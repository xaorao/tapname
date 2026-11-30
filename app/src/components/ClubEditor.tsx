"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/account";
import { type Block, type ClubBlock, type PostBlock, newBlockId } from "@/lib/blocks";
import type { Address } from "viem";
import { LEVELS } from "@/lib/levels";
import { refuse } from "@/lib/refuse";

/** Seats of a club: a name, a monthly price and what the seat gets. Cheapest first; dearer seats include the cheaper. */
export function ClubEditor({ block, onChange }: { block: ClubBlock; onChange: (c: Partial<ClubBlock>) => void }) {
  const setTier = (i: number, c: Partial<ClubBlock["tiers"][number]>) => onChange({ tiers: block.tiers.map((t, k) => (k === i ? { ...t, ...c } : t)) });
  return (
    <>
      <label className="stack" style={{ gap: 4 }}>
        <span className="label">What members are supporting</span>
        <textarea className="textarea" rows={2} value={block.body} maxLength={300} onChange={(e) => onChange({ body: e.target.value })} />
      </label>
      {block.tiers.map((t, i) => (
        <fieldset key={t.id} className="card flat stack" style={{ gap: 6, borderRadius: 16, padding: 10 }}>
          <legend className="label" style={{ padding: "0 4px" }}>Seat {i + 1}</legend>
          <div className="row">
            <input className="input grow" aria-label={`Seat ${i + 1} name`} value={t.name} maxLength={24} onChange={(e) => setTier(i, { name: e.target.value })} />
            <input className="input" style={{ width: 84 }} inputMode="decimal" aria-label={`Seat ${i + 1} dollars a month`} defaultValue={t.price / 100}
              onBlur={(e) => {
                const v = Math.round(Number(e.target.value) * 100);
                if (Number.isFinite(v) && v >= 50 && v <= 50_000) setTier(i, { price: v });
                else refuse(e.target, String(t.price / 100), "A seat costs from $0.50 to $500 a month.");
              }} />
          </div>
          <input className="input" aria-label={`Seat ${i + 1} perks`} value={t.perks} maxLength={200} placeholder="What this seat gets" onChange={(e) => setTier(i, { perks: e.target.value })} />
          <label className="row small" style={{ gap: 8 }}>
            Most members (blank: no limit)
            <input className="input" style={{ width: 84 }} inputMode="numeric" aria-label={`Seat ${i + 1} most members`} value={t.limit || ""} onChange={(e) => setTier(i, { limit: Math.min(100_000, Number(e.target.value.replace(/\D/g, "")) || 0) })} />
          </label>
          {block.tiers.length > 1 && (
            <button type="button" className="btn small" style={{ alignSelf: "flex-start" }} onClick={() => onChange({ tiers: block.tiers.filter((_, k) => k !== i) })}>Remove seat</button>
          )}
        </fieldset>
      ))}
      {block.tiers.length < 3 && (
        <button type="button" className="btn small" style={{ alignSelf: "flex-start" }} onClick={() => onChange({ tiers: [...block.tiers, { id: newBlockId().slice(0, 8), name: "New seat", price: (block.tiers.at(-1)?.price ?? 300) * 2, perks: "", limit: 0 }] })}>
          Add a seat
        </button>
      )}
      <label className="row small" style={{ gap: 8 }}>
        Free trial of the first seat, in days (blank: none)
        <input className="input" style={{ width: 70 }} inputMode="numeric" aria-label="Free trial days" value={block.trialDays || ""} onChange={(e) => onChange({ trialDays: Math.min(30, Number(e.target.value.replace(/\D/g, "")) || 0) })} />
      </label>
      <p className="small muted">Members pay for a month at a time, or several at once. Nothing is ever taken on its own.</p>
    </>
  );
}

/** A post: a preview everyone sees, the rest for whoever is chosen. The rest is kept on the server, apart from the page. */
export function PostEditor({ owner, block, blocks, onChange, beforeSave }: { owner: Address; block: PostBlock; blocks: Block[]; onChange: (c: Partial<PostBlock>) => void; beforeSave: () => Promise<void> }) {
  const [body, setBody] = useState("");
  // What the owner types always wins over what is still loading from the server.
  const touched = useRef(false);
  const [state, setState] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const clubs = blocks.filter((b): b is ClubBlock => b.type === "club");

  useEffect(() => {
    beforeSave()
      .then(() => api<{ body?: string }>(`/api/posts?owner=${owner}&block=${block.id}`))
      .then((r) => {
        if (!touched.current) setBody(r.body ?? "");
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per post
  }, [owner, block.id]);

  async function save() {
    setBusy(true);
    setState(null);
    try {
      await beforeSave();
      await api("/api/posts", { method: "PUT", body: JSON.stringify({ blockId: block.id, body }) });
      setState({ ok: true, text: "Post saved." });
    } catch (e) {
      setState({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <label className="stack" style={{ gap: 4 }}>
        <span className="label">Preview, shown to everyone</span>
        <textarea className="textarea" rows={2} value={block.preview} maxLength={300} onChange={(e) => onChange({ preview: e.target.value })} />
      </label>
      <label className="stack" style={{ gap: 4 }}>
        <span className="label">Who can read the rest</span>
        <select className="input" value={block.audience} onChange={(e) => onChange({ audience: e.target.value })}>
          <option value="">Everyone</option>
          {LEVELS.slice(0, 4).map((l) => <option key={l.level} value={`level:${l.level}`}>Supporters: {l.name} and above (${l.from / 100} given)</option>)}
          {clubs.flatMap((c) => c.tiers.map((t) => <option key={`${c.id}:${t.id}`} value={`${c.id}:${t.id}`}>{c.title}: {t.name} and above</option>))}
        </select>
      </label>
      <label className="stack" style={{ gap: 4 }}>
        <span className="label">The rest of the post</span>
        <textarea className="textarea" rows={5} value={body} maxLength={20_000} onChange={(e) => { touched.current = true; setBody(e.target.value); }} />
      </label>
      <button type="button" className="btn small primary" style={{ alignSelf: "flex-start" }} disabled={busy} onClick={save}>{busy ? "Saving…" : "Save post"}</button>
      {state && <p className={`notice ${state.ok ? "good" : "bad"}`} role={state.ok ? "status" : "alert"}>{state.text}</p>}
    </>
  );
}
