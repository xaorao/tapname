import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Board } from "@/components/Board";
import { Icon } from "@/components/Icon";
import { lookup } from "@/server/profile";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Board", robots: { index: false } };

/** A community board on someone's page. Its messages are fetched only for a viewer the board is open to. */
export default async function BoardPage({ params }: { params: Promise<{ name: string; block: string }> }) {
  const { name, block } = await params;
  const r = await lookup(name);
  if ("redirect" in r) redirect(`${r.redirect}/board/${block}`);
  if ("notFound" in r) notFound();
  const { profile } = r;
  const b = profile.page?.blocks.find((x) => x.id === block && x.type === "board" && !x.hidden);
  if (!b || b.type !== "board") notFound();
  const who = profile.page?.displayName || profile.slug;
  return (
    <main className="shell" data-theme={profile.page?.theme ?? "ichigo"}>
      <div className="screen">
        <div className="row">
          <Link href={`/${profile.slug}`} className="round-btn" aria-label={`Back to ${who}'s page`}><Icon name="back" stroke={3} /></Link>
          <div className="stack" style={{ gap: 0, minWidth: 0 }}>
            <span className="jp" lang="ja">みんなの ひろば</span>
            <h1 className="display" style={{ fontSize: 23, overflowWrap: "anywhere" }}>{b.title}</h1>
          </div>
        </div>
        {b.body && <p style={{ fontSize: 14.5, fontWeight: 700, overflowWrap: "anywhere" }}>{b.body}</p>}
        <Board owner={profile.payee} slug={profile.slug} block={b} />
      </div>
    </main>
  );
}
