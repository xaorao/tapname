import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CampaignPanel } from "@/components/Campaign";
import { Icon } from "@/components/Icon";
import { getPrice } from "@/lib/price";
import { lookup } from "@/server/profile";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ name: string; block: string }>; searchParams: Promise<{ pledged?: string }> };

async function load(p: Props["params"]) {
  const { name, block } = await p;
  const r = await lookup(name);
  if ("redirect" in r) redirect(`${r.redirect}/fund/${block}`);
  if ("notFound" in r) notFound();
  const b = r.profile.page?.blocks.find((x) => x.id === block && x.type === "campaign" && !x.hidden);
  if (!b || b.type !== "campaign") notFound();
  return { profile: r.profile, b };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { b } = await load(params);
  return { title: b.title, description: b.body || undefined };
}

/** An all-or-nothing campaign. Everything about its money is read from the campaigns contract. */
export default async function CampaignPage({ params, searchParams }: Props) {
  const { profile, b } = await load(params);
  const who = profile.page?.displayName || profile.slug;
  const usdE8 = await getPrice().then((p) => p.usdE8.toString()).catch(() => null);
  return (
    <main className="shell" data-theme={profile.page?.theme ?? "ichigo"} style={{ ["--shell-bg" as string]: "var(--page-bg)" }}>
      <div className="screen" style={{ ["--screen-bg" as string]: "var(--page-bg)" }}>
        <div className="row between">
          <Link href={`/${profile.slug}`} className="round-btn" aria-label={`Back to ${who}'s page`}><Icon name="back" stroke={3} /></Link>
          <Link href={`/${profile.slug}`} className="pill" style={{ textDecoration: "none", padding: "4px 14px" }}>{who}</Link>
        </div>
        <div className="stack" style={{ gap: 4 }}>
          <span className="jp" lang="ja">おうえん ぼしゅう</span>
          <h1 className="display" style={{ fontSize: 26, overflowWrap: "anywhere" }}>{b.title}</h1>
          {b.body && <p style={{ fontSize: 14.5, fontWeight: 700, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{b.body}</p>}
        </div>
        {(await searchParams).pledged === "1" && <p role="status" className="notice good">Pledged! Thank you. It is held safely until the campaign ends.</p>}
        <CampaignPanel owner={profile.payee} slug={profile.slug} who={who} block={b} usdE8={usdE8} />
      </div>
    </main>
  );
}
