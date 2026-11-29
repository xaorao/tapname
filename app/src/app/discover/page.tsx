import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Mochi } from "@/components/Mochi";
import { plural } from "@/lib/format";
import { type Sort, discover } from "@/server/discover";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Discover", description: "Find people to support, by name." };

const SORTS: [Sort, string, string][] = [
  ["trending", "Trending", "Most people paying in the last 7 days"],
  ["new", "New", "Newest pages first"],
  ["top", "Top", "Most supporters ever"],
];

/** A public list of pages: trending, new and top, with search. */
export default async function DiscoverPage({ searchParams }: { searchParams: Promise<{ sort?: string; q?: string }> }) {
  const sp = await searchParams;
  const sort: Sort = sp.sort === "new" || sp.sort === "top" ? sp.sort : "trending";
  const q = (sp.q ?? "").trim().slice(0, 40);
  const pages = await discover(sort, q);
  const href = (s: Sort) => `/discover?sort=${s}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  return (
    <main className="shell">
      <div className="screen">
        <div className="row">
          <Link href="/" className="round-btn" aria-label="Home"><Icon name="back" stroke={3} /></Link>
          <div className="stack" style={{ gap: 0 }}>
            <span className="jp" lang="ja">みつける</span>
            <h1 className="display" style={{ fontSize: 24 }}>Discover</h1>
          </div>
        </div>
        <form action="/discover" className="row" role="search">
          <input type="hidden" name="sort" value={sort} />
          <input className="input grow" type="search" name="q" defaultValue={q} placeholder="Search by name or words" aria-label="Search pages" maxLength={40} />
          <button type="submit" className="btn small primary">Search</button>
        </form>
        <nav className="row" style={{ gap: 6 }} aria-label="Sort by">
          {SORTS.map(([s, label]) => (
            <Link key={s} href={href(s)} aria-current={sort === s ? "true" : undefined} className={`pill ${sort === s ? "bg-butter" : ""}`} style={{ textDecoration: "none", minHeight: 32 }}>{label}</Link>
          ))}
        </nav>
        <Link href="/discover/events" className="btn small bg-cream" style={{ alignSelf: "flex-start" }}>Events near you</Link>
        <p className="small muted">{SORTS.find(([s]) => s === sort)![2]}. Ranked by the number of people, never by the amount of money.</p>
        <div className="stack" style={{ gap: 8 }}>
          {pages.length === 0 && <p className="notice center">{q ? `Nothing found for "${q}".` : "No pages yet."}</p>}
          {pages.map((p) => (
            <Link key={p.handle} href={`/${p.handle}`} className="card flat row" style={{ textDecoration: "none", borderRadius: 20, padding: "10px 12px" }} data-testid="listing" data-theme={p.theme}>
              <span style={{ width: 46, height: 46, flexShrink: 0, borderRadius: "50%", background: "var(--lavender)", border: "var(--line-thin)", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><Mochi size={32} /></span>
              <span className="stack grow" style={{ gap: 0, minWidth: 0 }}>
                <span className="strong" style={{ fontSize: 15.5, overflowWrap: "anywhere" }}>{p.displayName || p.handle}</span>
                {p.bio && <span className="small" style={{ fontSize: 12.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.bio}</span>}
                <span className="small muted" style={{ fontSize: 11.5 }}>
                  {plural(p.supporters, "supporter")}{sort === "trending" ? " this week" : ""} · {plural(p.followers, "follower")}
                </span>
              </span>
            </Link>
          ))}
        </div>
        <Link href="/start" className="btn butter block push">Make your own page</Link>
      </div>
    </main>
  );
}
