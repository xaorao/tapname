import Link from "next/link";
import { PRODUCT } from "@/lib/config";
import { Mochi } from "./Mochi";

/** A plain reading page: used for the written limits and the proof page. */
export function DocPage({ jp, title, lede, children }: { jp: string; title: string; lede: string; children: React.ReactNode }) {
  return (
    <div style={{ minHeight: "100dvh", background: "var(--paper)" }}>
      <header style={{ maxWidth: 820, margin: "0 auto", padding: "22px 20px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Link href="/" className="row" style={{ textDecoration: "none", gap: 10 }}>
          <Mochi size={34} />
          <span className="display" style={{ fontSize: 22 }}>{PRODUCT.wordmark}</span>
        </Link>
        <Link href="/start" className="btn small primary">Claim your name</Link>
      </header>
      <main style={{ maxWidth: 820, margin: "0 auto", padding: "16px 20px 72px", display: "flex", flexDirection: "column", gap: 18 }}>
        <span className="jp" lang="ja" style={{ letterSpacing: 3 }}>{jp}</span>
        <h1 className="display" style={{ fontSize: "clamp(30px, 6vw, 46px)" }}>{title}</h1>
        <p style={{ fontSize: 18, fontWeight: 700, lineHeight: 1.6 }}>{lede}</p>
        {children}
      </main>
      <footer style={{ maxWidth: 820, margin: "0 auto", padding: "0 20px 48px", display: "flex", flexWrap: "wrap", gap: "8px 22px", fontWeight: 700, fontSize: 14.5 }}>
        <Link href="/">Home</Link>
        <Link href="/proof">Contracts and proof</Link>
        <Link href="/limits">Honest limits</Link>
        <Link href="/developers">Developers</Link>
        <Link href="/discover">Discover</Link>
        <a href="https://github.com/xaorao/tapname" target="_blank" rel="noopener noreferrer">Source code</a>
      </footer>
    </div>
  );
}

export function DocCard({ title, tint = "", children }: { title: string; tint?: string; children: React.ReactNode }) {
  return (
    <section className={`card ${tint} stack`} style={{ borderRadius: 24, gap: 8, padding: "18px 20px" }}>
      <h2 className="display" style={{ fontSize: 19 }}>{title}</h2>
      <div className="stack" style={{ gap: 8, fontSize: 15.5, fontWeight: 700, lineHeight: 1.55 }}>{children}</div>
    </section>
  );
}
