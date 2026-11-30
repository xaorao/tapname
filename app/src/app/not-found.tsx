import type { Metadata } from "next";
import Link from "next/link";
import { Mochi } from "@/components/Mochi";

export const metadata: Metadata = { title: "Not found" };

/** Shown for an address that leads nowhere: a name nobody has, a block that was removed, a mistyped link. */
export default function NotFound() {
  return (
    <main className="shell">
      <div className="screen" style={{ alignItems: "center", justifyContent: "center", textAlign: "center" }}>
        <Mochi mood="sleepy" size={120} />
        <span className="jp" lang="ja">みつからない</span>
        <h1 className="display" style={{ fontSize: 26 }}>Nothing lives here</h1>
        <p style={{ fontWeight: 700 }}>The address may be misspelt, or what it led to was taken down by its owner. If someone sent you this link, ask them for a fresh one.</p>
        <div className="stack" style={{ gap: 8, width: "100%" }}>
          <Link href="/discover" className="btn primary big block">Find someone in Discover</Link>
          <Link href="/start" className="btn butter block">Claim this as your own name</Link>
          <Link href="/" className="btn ghost">Go home</Link>
        </div>
      </div>
    </main>
  );
}
