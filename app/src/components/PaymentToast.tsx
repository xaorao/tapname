"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/account";
import { formatUsd } from "@/lib/price";
import type { Dashboard } from "@/lib/useDashboard";

const SEEN = "tn.lastPaymentSeen";

/**
 * Tells the owner the moment someone pays them, on whichever screen of the app they are, with one tap to say thanks.
 * It only works while the app is open; nothing is pushed to a closed phone.
 */
export function PaymentToast() {
  const [news, setNews] = useState<{ id: number; who: string; cents: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let alive = true;
    const check = async () => {
      try {
        const d = await api<Dashboard>("/api/dashboard");
        if (!alive) return;
        const newest = d.recent[0];
        const newestId = newest?.id ?? 0;
        const before = sessionStorage.getItem(SEEN);
        sessionStorage.setItem(SEEN, String(newestId));
        // the first look only records where things stand; later ones announce what is new
        if (before !== null && newest && newestId > Number(before)) {
          setNews({ id: newest.id, who: newest.anonymous ? "Someone kind" : newest.who, cents: newest.cents });
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => setNews(null), 8000);
        }
      } catch {
        // not signed in, or offline: stay quiet
      }
    };
    void check();
    const t = setInterval(check, 6000);
    return () => {
      alive = false;
      clearInterval(t);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  if (!news) return null;
  return (
    <div role="status" className="card bg-mint row pop" style={{ position: "fixed", left: 0, right: 0, top: 14, margin: "0 auto", width: "min(400px, calc(100vw - 28px))", zIndex: 50, borderRadius: 20, padding: "10px 12px" }} data-testid="payment-toast">
      <span className="strong grow" style={{ fontSize: 14 }}>{news.who} just sent you {formatUsd(news.cents)}</span>
      <Link href="/app/wall" className="btn small primary" onClick={() => setNews(null)}>Say thanks</Link>
      <button type="button" className="btn small" aria-label="Dismiss" onClick={() => setNews(null)} style={{ padding: "0 12px" }}>×</button>
    </div>
  );
}
