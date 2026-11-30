import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { OwnerBar } from "@/components/OwnerBar";
import { PublicPage } from "@/components/PublicPage";
import { blockRef, defaultBlocks } from "@/lib/blocks";
import { PRODUCT } from "@/lib/config";
import { publicWallOf, raisedFor, totalsOf } from "@/server/indexer";
import { labelFor } from "@/server/labels";
import { lookup } from "@/server/profile";
import { campaignRow } from "@/server/campaigns";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ name: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = await lookup((await params).name);
  if (!("profile" in r)) return { title: "Not found" };
  const who = r.profile.page?.displayName || r.profile.slug;
  return { title: `Pay ${who}`, description: r.profile.page?.bio || `Send ${who} money by name on ${PRODUCT.name}.` };
}

export default async function NamePage({ params }: Props) {
  const r = await lookup((await params).name);
  if ("redirect" in r) redirect(r.redirect);
  if ("notFound" in r) notFound();
  const { profile } = r;
  const page = profile.page;
  const wall = publicWallOf(profile.payee, 3).map((w) => ({ id: w.id, who: w.anonymous ? "Someone kind" : labelFor(w.payer), cents: w.usd_cents, body: w.body, reply: w.reply }));
  const raised = Object.fromEntries(
    (page?.blocks ?? []).filter((b) => b.type === "goal").map((b) => [b.id, raisedFor(profile.payee, blockRef(profile.payee, b.id))]),
  );
  return (
    <main className="shell" data-theme={page?.theme ?? "ichigo"} style={{ ["--shell-bg" as string]: "var(--page-bg)" }}>
      <PublicPage
        slug={profile.slug}
        qieName={profile.qieName}
        verifiedPerson={profile.verifiedPerson}
        payee={profile.payee}
        displayName={page?.displayName ?? profile.slug}
        bio={page?.bio ?? (page ? "" : "This name has not set up a page yet. You can still pay it.")}
        theme={page?.theme ?? "ichigo"}
        // a campaign is shown once it has started on the chain; before that there is nothing a visitor can do with it
        blocks={page ? page.blocks.filter((b) => b.type !== "campaign" || campaignRow(profile.payee, b.id)) : defaultBlocks().map((b) => ({ ...b, id: "direct", title: `Send ${profile.slug} money` }))}
        received={profile.received}
        supporters={profile.supporters}
        wall={wall}
        raised={raised}
        earnedCents={page?.showEarnings ? totalsOf(profile.payee).cents : null}
        ownerBar={<OwnerBar wallet={profile.payee} />}
        canFollow={!!page}
      />
    </main>
  );
}
