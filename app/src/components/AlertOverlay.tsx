"use client";

import { useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import { formatUsd } from "@/lib/price";
import { Mochi } from "./Mochi";

type Alert = { id: number; who: string; cents: number; body: string | null };

/**
 * A stream overlay: shows each new payment for a few seconds on a see-through background, one at a time.
 * Opened as a browser source in streaming software. Payments made before it was opened are not replayed.
 */
export function AlertOverlay({ owner, who, voice }: { owner: Address; who: string; voice: boolean }) {
  const [current, setCurrent] = useState<Alert | null>(null);
  const [ready, setReady] = useState(false);
  const queue = useRef<Alert[]>([]);
  const after = useRef<number | null>(null);
  const showing = useRef(false);

  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    let stop = false;
    const next = () => {
      const a = queue.current.shift();
      if (!a) {
        showing.current = false;
        setCurrent(null);
        return;
      }
      showing.current = true;
      setCurrent(a);
      if (voice && "speechSynthesis" in window) {
        const text = `${a.who} sent ${formatUsd(a.cents)}${a.body ? `. ${a.body}` : ""}`;
        window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
      }
      setTimeout(next, 6000);
    };
    const poll = async () => {
      try {
        const r = (await (await fetch(`/api/alerts?owner=${owner}&after=${after.current ?? 0}`, { cache: "no-store" })).json()) as { latest: number; alerts: Alert[] };
        if (after.current === null) {
          after.current = r.latest; // start from now
          setReady(true);
        } else if (r.alerts.length > 0) {
          after.current = r.alerts[r.alerts.length - 1].id;
          queue.current.push(...r.alerts);
          if (!showing.current) next();
        }
      } catch {
        /* the next poll tries again */
      }
      if (!stop) setTimeout(poll, 2500);
    };
    void poll();
    return () => {
      stop = true;
    };
  }, [owner, voice]);

  return (
    <div style={{ minHeight: "100dvh", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: 24 }} data-ready={ready} data-testid="overlay">
      {current && (
        <div key={current.id} role="status" className="card bg-cream row alert-pop" style={{ borderRadius: 28, boxShadow: "0 8px 0 var(--ink)", maxWidth: 460, gap: 14 }} data-testid="alert">
          <Mochi mood="joy" size={76} />
          <div className="stack" style={{ gap: 2, minWidth: 0 }}>
            <span className="display" style={{ fontSize: 22, overflowWrap: "anywhere" }}>{current.who} sent {formatUsd(current.cents)}!</span>
            {current.body && <span style={{ fontSize: 16, fontWeight: 700, overflowWrap: "anywhere" }}>&ldquo;{current.body}&rdquo;</span>}
            <span className="small" style={{ color: "#6b4a63" }}>Thank you from {who}</span>
          </div>
        </div>
      )}
    </div>
  );
}
