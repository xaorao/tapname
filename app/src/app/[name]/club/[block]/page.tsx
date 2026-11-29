import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ClubSeats } from "@/components/ClubSeats";
import { Icon } from "@/components/Icon";
import { plural } from "@/lib/format";
import { membersOf } from "@/server/clubs";
import { lookup } from "@/server/profile";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Club" };

/** A club: its seats and what each gets. Joining is a payment for a month through the same checkout. */
export default async function ClubPage({ params }: { params: Promise<{ name: string; block: string }> }) {
  const { name, block } = await params;
  const r = await lookup(name);
  if ("redirect" in r) redirect(`${r.redirect}/club/${block}`);
  if ("notFound" in r) notFound();
  const { profile } = r;
  const club = profile.page?.blocks.find((b) => b.id === block && b.type === "club" && !b.hidden);
  if (!club || club.type !== "club") notFound();
  const who = profile.page?.displayName || profile.slug;
  const members = (await membersOf(profile.payee)).length;

  return (
    <main className="shell" style={{ ["--shell-bg" as string]: "var(--wash-butter)" }}>
      <div className="screen" style={{ ["--screen-bg" as string]: "var(--wash-butter)", color: "var(--on-wash)" }}>
        <div className="row">
          <Link href={`/${profile.slug}`} className="round-btn bg-cream" aria-label={`Back to ${who}'s page`}><Icon name="back" stroke={3} /></Link>
          <div className="stack" style={{ gap: 0, minWidth: 0 }}>
            <span className="jp" lang="ja">クラブ</span>
            <h1 className="display" style={{ fontSize: 23, overflowWrap: "anywhere" }}>{club.title}</h1>
          </div>
        </div>
        <p style={{ fontSize: 14, fontWeight: 700 }}>
          {club.body || `Support ${who} every month.`} {members === 0 ? "Be the first member." : `${plural(members, "member")} so far.`}
        </p>
        <ClubSeats owner={profile.payee} slug={profile.slug} clubId={club.id} tiers={club.tiers} trialDays={club.trialDays} />
      </div>
    </main>
  );
}
