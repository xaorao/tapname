import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PayForm } from "@/components/PayForm";
import { blockRef } from "@/lib/blocks";
import { getPrice } from "@/lib/price";
import { campaignView } from "@/server/campaigns";
import { syncReceipts } from "@/server/indexer";
import { lookup } from "@/server/profile";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pledge", robots: { index: false } };

type Props = { params: Promise<{ name: string; block: string }>; searchParams: Promise<{ amount?: string }> };

/** The pledge screen: the same pay screen as everywhere else, sending to the campaigns contract. */
export default async function PledgePage({ params, searchParams }: Props) {
  const [{ name, block }, q] = await Promise.all([params, searchParams]);
  const r = await lookup(name);
  if ("redirect" in r) redirect(`${r.redirect}/fund/${block}/pledge`);
  if ("notFound" in r) notFound();
  const { profile } = r;
  const b = profile.page?.blocks.find((x) => x.id === block && x.type === "campaign" && !x.hidden);
  if (!b || b.type !== "campaign") notFound();
  const home = `/${profile.slug}/fund/${b.id}`;
  await syncReceipts(0).catch(() => undefined);
  const c = await campaignView(profile.payee, b, null);
  // Only a running campaign takes pledges; anything else goes back to the campaign page, which says why.
  if (!c || c.outcome !== "funding") redirect(home);

  let price: { usdE8: string; source: "feed" | "pool"; feedAge: number } | null = null;
  try {
    const p = await getPrice();
    price = { usdE8: p.usdE8.toString(), source: p.source, feedAge: p.feedAge };
  } catch {
    price = null;
  }
  const asked = Number(q.amount);
  // With rewards, the amounts offered are the rewards still open. A full reward cannot be chosen.
  const open = c.rewards.filter((r) => !r.full);
  if (c.rewards.length > 0 && open.length === 0) redirect(home);
  const amounts = c.rewards.length > 0 ? [...new Set(open.map((r) => r.amount))].sort((x, y) => x - y) : b.amounts;
  if (c.rewards.some((r) => r.full && r.amount === asked)) redirect(home);
  const initial = Number.isInteger(asked) && asked >= 50 && asked <= 50_000 ? asked : amounts[Math.min(1, amounts.length - 1)];
  const labels = c.rewards.length > 0 ? Object.fromEntries(open.map((r) => [r.amount, r.title])) : undefined;
  const who = profile.page?.displayName || profile.slug;
  return (
    <main className="shell" data-theme={profile.page?.theme ?? "ichigo"} style={{ ["--shell-bg" as string]: "var(--page-bg)" }}>
      <PayForm
        slug={profile.slug}
        qieName={profile.qieName}
        payee={profile.payee}
        displayName={who}
        received={profile.received}
        title={`Pledge to ${b.title}`}
        subtitle="All or nothing: your pledge is held until the end. If the goal is missed, all of it comes back to you."
        amounts={amounts}
        amountLabels={labels}
        initialCents={initial}
        hideNote
        blockRef={blockRef(profile.payee, b.id)}
        price={price}
        returnPath={`${home}/pledge?amount=${initial}`}
        campaign={{ id: c.id, back: home, ends: new Date(c.endsAt * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC" }}
      />
    </main>
  );
}
