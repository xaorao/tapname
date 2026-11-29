import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BadgeList } from "@/components/BadgeList";
import { Icon } from "@/components/Icon";
import { lookup } from "@/server/profile";
import { badgesOf } from "@/server/supporters";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Supporter badges" };

/** The supporter record a fan can show: who they support and the level reached, worked out from receipts on the chain. */
export default async function SupportsPage({ params }: { params: Promise<{ name: string }> }) {
  const r = await lookup((await params).name);
  if ("redirect" in r) redirect(`${r.redirect}/supports`);
  if ("notFound" in r) notFound();
  const { profile } = r;
  const who = profile.page?.displayName || profile.slug;
  const badges = await badgesOf(profile.payee);
  return (
    <main className="shell">
      <div className="screen">
        <div className="row">
          <Link href={`/${profile.slug}`} className="round-btn" aria-label={`Back to ${who}'s page`}><Icon name="back" stroke={3} /></Link>
          <div className="stack" style={{ gap: 0, minWidth: 0 }}>
            <span className="jp" lang="ja">おうえん</span>
            <h1 className="display" style={{ fontSize: 23, overflowWrap: "anywhere" }}>Who {who} supports</h1>
          </div>
        </div>
        <p className="notice">Each badge comes from real payments with receipts on the QIE chain. It cannot be bought any other way, and nobody can hand one out.</p>
        <BadgeList badges={badges} empty={`${who} has no supporter badges yet.`} />
      </div>
    </main>
  );
}
