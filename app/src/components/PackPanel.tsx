"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { Address } from "viem";
import { api, useAccount } from "@/lib/account";
import type { BookingBlock } from "@/lib/blocks";
import { formatUsd } from "@/lib/price";
import { LocalTime } from "./LocalTime";
import { plural } from "@/lib/format";

type Reply = { owner: boolean; credits: { bought: number; used: number; left: number } | null; mine: string[]; booked?: { slot: string; who: string }[]; free: string[] };

/** A package of sessions: the offer, the buyer's sessions counting down, booking a time with one, and giving it back. */
export function PackPanel({ owner, slug, block }: { owner: Address; slug: string; block: BookingBlock }) {
  const { account } = useAccount();
  const [r, setR] = useState<Reply | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<Reply>(`/api/packs?owner=${owner}&block=${block.id}`).then(setR).catch(() => undefined), [owner, block.id]);
  useEffect(() => {
    if (account !== undefined) void load();
  }, [account, load]);

  async function act(action: "book" | "cancel", slot: string) {
    setBusy(true);
    setError(null);
    try {
      await api("/api/packs", { method: "POST", body: JSON.stringify({ action, owner, blockId: block.id, slot }) });
    } catch (e) {
      setError((e as Error).message);
    }
    await load();
    setBusy(false);
  }

  if (block.packSessions < 2 || !r) return null;
  const each = Math.round(block.packPrice / block.packSessions);
  const saving = block.price * block.packSessions - block.packPrice;
  const c = r.credits;

  if (r.owner) {
    return (
      <section className="card bg-cream stack" style={{ borderRadius: 22, gap: 6 }} aria-label="Booked with packages">
        <h2 className="strong" style={{ fontSize: 14 }}>Booked with a package</h2>
        {r.booked?.length === 0 && <p className="small muted">Nobody yet.</p>}
        {r.booked?.map((x) => (
          <div key={x.slot} className="row between" data-testid="pack-booked">
            <span className="small strong"><LocalTime iso={x.slot} /></span>
            <span className="small">{x.who}</span>
          </div>
        ))}
      </section>
    );
  }

  return (
    <section className="card bg-cream stack" style={{ borderRadius: 22, gap: 8 }} aria-label="Package of sessions" data-testid="pack">
      {c && c.bought > 0 ? (
        <>
          <div className="row between">
            <span className="display" style={{ fontSize: 16 }} data-testid="pack-left">{c.left} of {c.bought} sessions left</span>
            <span className="pill bg-mint">your package</span>
          </div>
          {r.mine.map((s) => (
            <div key={s} className="row between" data-testid="pack-mine">
              <span className="small strong">Booked: <LocalTime iso={s} /></span>
              {Date.parse(s) / 1000 - block.cancelHours * 3600 > Date.now() / 1000 ? (
                <button type="button" className="btn small" disabled={busy} onClick={() => act("cancel", s)}>Give it back</button>
              ) : (
                <span className="small muted" data-testid="pack-kept">Too close to the start to give back</span>
              )}
            </div>
          ))}
          {c.left > 0 && r.free.length > 0 && (
            <>
              <span className="label">Use a session for</span>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
                {r.free.map((s) => (
                  <button key={s} type="button" className="btn small primary" disabled={busy} onClick={() => act("book", s)} data-testid="pack-slot"><LocalTime iso={s} /></button>
                ))}
              </div>
            </>
          )}
          {c.left === 0 && <Link href={`/${slug}/book/${block.id}/pack`} className="btn small" style={{ alignSelf: "flex-start" }}>Buy another package</Link>}
        </>
      ) : (
        <>
          <div className="row between">
            <span className="display" style={{ fontSize: 16 }}>{plural(block.packSessions, "session")} for {formatUsd(block.packPrice).replace(".00", "")}</span>
            {saving > 0 && <span className="pill bg-butter">save {formatUsd(saving).replace(".00", "")}</span>}
          </div>
          <p className="small">That is {formatUsd(each)} a session. Book each one when you like. Paid to the seller up front, not held in the locked box.</p>
          <Link href={`/${slug}/book/${block.id}/pack`} className="btn small primary" style={{ alignSelf: "flex-start" }}>Buy the package</Link>
        </>
      )}
      {error && <p role="alert" className="notice bad">{error}</p>}
    </section>
  );
}
