"use client";

import Link from "next/link";
import QRCode from "qrcode";
import { useCallback, useEffect, useState } from "react";
import type { Address } from "viem";
import { api, useAccount } from "@/lib/account";
import { plural } from "@/lib/format";
import { formatUsd } from "@/lib/price";
import { CopyButton } from "./CopyButton";

type Reply = { going: number; full: boolean; ticket: string | null; owner: boolean; guests?: { who: string; checkedIn: boolean }[] };

/** The bottom of an event page: get a ticket, or the ticket itself with its code for the door. */
export function EventTicket({ owner, slug, blockId, price, place, past }: { owner: Address; slug: string; blockId: string; price: number; place: string; past: boolean }) {
  const { account, signUp, signIn } = useAccount();
  const [reply, setReply] = useState<Reply | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api<Reply>(`/api/events?owner=${owner}&block=${blockId}`).then(setReply).catch((e: Error) => setError(e.message)), [owner, blockId]);
  useEffect(() => {
    if (account !== undefined) void load();
  }, [account, load]);
  useEffect(() => {
    if (!reply?.ticket) return setQr(null);
    QRCode.toString(reply.ticket, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#3B2A3A", light: "#FFFFFF" } }).then(setQr).catch(() => setQr(null));
  }, [reply?.ticket]);

  async function act(action: "rsvp" | "cancel", existing = false) {
    setBusy(true);
    setError(null);
    try {
      if (!account) await (existing ? signIn() : signUp("Tapname"));
      await api("/api/events", { method: "POST", body: JSON.stringify({ action, owner, blockId }) });
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const isLink = /^https?:\/\//i.test(place);
  return (
    <>
      <p className="small strong" data-testid="going">{reply ? (reply.going === 0 ? "Nobody yet. Be the first." : `${plural(reply.going, "person", "people")} going`) : " "}</p>

      {reply?.owner && (
        <section className="card stack" style={{ borderRadius: 22, gap: 8 }} aria-label="Guest list">
          <div className="row between">
            <h2 className="strong" style={{ fontSize: 14 }}>Guest list</h2>
            <Link href="/app/checkin" className="btn small primary">Check guests in</Link>
          </div>
          {reply.guests?.length === 0 && <p className="small muted">No guests yet.</p>}
          {reply.guests?.map((g) => (
            <div key={g.who} className="row between" data-testid="guest">
              <span className="small strong">{g.who}</span>
              <span className={`pill ${g.checkedIn ? "bg-mint" : ""}`}>{g.checkedIn ? "arrived" : "coming"}</span>
            </div>
          ))}
        </section>
      )}

      {reply?.ticket ? (
        <section className="card bg-mint stack push" style={{ borderRadius: 26, gap: 10, alignItems: "center" }} aria-label="Your ticket" data-testid="ticket">
          <span className="display" style={{ fontSize: 17 }}>You are going!</span>
          {qr && <div role="img" aria-label="Your ticket code, to show at the door" style={{ width: 190, height: 190, background: "#fff", border: "var(--line)", borderRadius: 18, overflow: "hidden" }} dangerouslySetInnerHTML={{ __html: qr }} />}
          <span className="small">Show this at the door. It works once.</span>
          <CopyButton text={reply.ticket} label="Copy ticket code" />
          {isLink && <a href={place} target="_blank" rel="noopener noreferrer" className="btn block">Open the event link</a>}
          {price === 0 && !past && <button type="button" className="btn ghost" disabled={busy} onClick={() => act("cancel")}>I cannot come</button>}
        </section>
      ) : !reply?.owner ? (
        <div className="stack push" style={{ gap: 8 }}>
          {error && <p role="alert" className="notice bad">{error}</p>}
          {past ? (
            <p className="notice">This event has happened.</p>
          ) : reply?.full ? (
            <p className="notice warn">This event is full.</p>
          ) : price === 0 ? (
            <>
              <button type="button" className="btn primary big block" disabled={busy || !reply} onClick={() => act("rsvp")}>{busy ? "One moment…" : "I am going (free)"}</button>
              {account === null && <button type="button" className="btn ghost" onClick={() => act("rsvp", true)}>I already have an account</button>}
            </>
          ) : (
            <Link href={`/${slug}/pay?block=${blockId}`} className="btn primary big block">Get a ticket for {formatUsd(price).replace(".00", "")}</Link>
          )}
          <p className="small muted center">{price === 0 ? "No payment. Your ticket is a code to show at the door." : "Your receipt is your ticket."}</p>
        </div>
      ) : null}
    </>
  );
}
