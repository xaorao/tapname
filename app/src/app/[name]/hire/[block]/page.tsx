import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PayForm } from "@/components/PayForm";
import { stageRef } from "@/lib/blocks";
import { formatUsd } from "@/lib/price";
import { priceProp } from "@/server/price-prop";
import { lookup } from "@/server/profile";
import { plural } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Commission" };

type Props = { params: Promise<{ name: string; block: string }> };

/**
 * Commissioning custom work in steps. Every step is paid now, each into its own held deal. The seller is paid
 * for a step only when the buyer releases it after seeing that step. Anything not released returns to the buyer.
 */
export default async function HirePage({ params }: Props) {
  const { name, block } = await params;
  const r = await lookup(name);
  if ("redirect" in r) redirect(`${r.redirect}/hire/${block}`);
  if ("notFound" in r) notFound();
  const { profile } = r;
  const b = profile.page?.blocks.find((x) => x.id === block && x.type === "commission" && !x.hidden);
  if (!b || b.type !== "commission") notFound();
  const who = profile.page?.displayName || profile.slug;
  const total = b.stages.reduce((n, s) => n + s.price, 0);
  if (total > 50_000) notFound();
  const expiresAt = Math.floor(Date.now() / 1000) + b.days * 86400;
  return (
    <main className="shell" data-theme={profile.page?.theme ?? "ichigo"} style={{ ["--shell-bg" as string]: "var(--page-bg)" }}>
      <PayForm
        slug={profile.slug}
        qieName={null}
        payee={profile.payee}
        displayName={who}
        received={profile.received}
        title={b.title}
        subtitle={b.body || undefined}
        amounts={[total]}
        initialCents={total}
        fixedAmount
        blockRef={stageRef(profile.payee, b.id, 0)}
        price={await priceProp()}
        returnPath={`/${profile.slug}/hire/${b.id}`}
        noteLabel="What would you like made?"
        noteRequired
        escrow={{
          cancelBy: 0,
          releaseAt: 0,
          expiresAt,
          stages: b.stages.map((s, i) => ({ ref: stageRef(profile.payee, b.id, i), cents: s.price })),
          terms: [
            ...b.stages.map((s, i) => `Step ${i + 1}, ${s.title}: ${formatUsd(s.price)}, held on its own.`),
            `${who} delivers each step. You release that step's money when you have seen it.`,
            `${who} has ${plural(b.days, "day")}. Any step you have not released by then comes back to you.`,
            `${who} can refund any step at any time.`,
          ],
        }}
      />
    </main>
  );
}
