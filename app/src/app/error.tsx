"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Mochi } from "@/components/Mochi";

/**
 * Shown when a screen could not be built, most often because the QIE network could not be reached.
 * It says whose fault it is, that no money is at risk, and what to do next.
 */
export default function ErrorScreen({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.warn("screen failed to load", error.digest ?? "");
  }, [error]);
  return (
    <main className="shell">
      <div className="screen" style={{ alignItems: "center", justifyContent: "center", textAlign: "center" }}>
        <Mochi mood="worried" size={120} />
        <span className="jp" lang="ja">ごめんね</span>
        <h1 className="display" style={{ fontSize: 26 }}>We could not load this just now</h1>
        <p style={{ fontWeight: 700 }}>
          This is on our side: we could not reach the QIE network. Nothing was sent and your money has not moved. It is safe on the chain, where it always is.
        </p>
        <div className="stack" style={{ gap: 8, width: "100%" }}>
          <button type="button" className="btn primary big block" onClick={reset}>Try again</button>
          <Link href="/" className="btn ghost">Go home</Link>
        </div>
        {error.digest && <p className="small muted">If it keeps happening, tell us this number: {error.digest}</p>}
      </div>
    </main>
  );
}
