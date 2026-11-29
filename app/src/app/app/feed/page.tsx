"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell, ScreenHeader } from "@/components/AppShell";
import { api } from "@/lib/account";
import { timeAgo } from "@/lib/format";

type Item = { who: string; slug: string; kind: string; title: string; detail: string; href: string; at: number };
type Reply = { feed: Item[]; following: { who: string; slug: string }[] };

/** What is new from the people the account follows. */
function Feed() {
  const [data, setData] = useState<Reply | null>(null);
  useEffect(() => {
    api<Reply>("/api/follow").then(setData).catch(() => setData({ feed: [], following: [] }));
  }, []);
  return (
    <>
      <ScreenHeader back="/app/money" jp="あたらしい" title="New from people you follow" />
      {!data && <p className="small muted center">Loading…</p>}
      {data && data.following.length === 0 && (
        <p className="notice center">You do not follow anyone yet. <Link href="/discover" className="strong">Find people in Discover</Link>.</p>
      )}
      {data && data.following.length > 0 && data.feed.length === 0 && <p className="notice center">Nothing new yet. It will show up here.</p>}
      <div className="stack" style={{ gap: 8 }}>
        {data?.feed.map((i) => (
          <Link key={i.href} href={i.href} className="card flat stack" style={{ textDecoration: "none", borderRadius: 18, gap: 2, padding: "10px 14px" }} data-testid="feed-item">
            <span className="small muted" style={{ fontSize: 12 }}>{i.who} · new {i.kind} · {timeAgo(i.at)}</span>
            <span className="strong" style={{ fontSize: 15.5, overflowWrap: "anywhere" }}>{i.title}</span>
            {i.detail && <span className="small" style={{ overflowWrap: "anywhere" }}>{i.detail}</span>}
          </Link>
        ))}
      </div>
      {data && data.following.length > 0 && (
        <section className="stack" style={{ gap: 6 }} aria-label="People you follow">
          <h2 className="label">You follow</h2>
          <div className="row wrap" style={{ gap: 6 }}>
            {data.following.map((f) => <Link key={f.slug} href={`/${f.slug}`} className="pill" style={{ textDecoration: "none", minHeight: 32 }}>{f.who}</Link>)}
          </div>
        </section>
      )}
      <Link href="/discover" className="btn ghost push">Find more people</Link>
    </>
  );
}

export default function FeedPage() {
  return <AppShell tabs={false}>{() => <Feed />}</AppShell>;
}
