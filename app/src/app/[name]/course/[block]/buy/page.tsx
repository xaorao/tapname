import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PayForm } from "@/components/PayForm";
import { blockRef } from "@/lib/blocks";
import { plural } from "@/lib/format";
import { getPrice } from "@/lib/price";
import { lookup } from "@/server/profile";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Buy the course", robots: { index: false } };

/** Buying a course: the usual pay screen at the course's one price. The receipt is what opens the lessons. */
export default async function BuyCoursePage({ params }: { params: Promise<{ name: string; block: string }> }) {
  const { name, block } = await params;
  const r = await lookup(name);
  if ("redirect" in r) redirect(`${r.redirect}/course/${block}/buy`);
  if ("notFound" in r) notFound();
  const { profile } = r;
  const b = profile.page?.blocks.find((x) => x.id === block && x.type === "course" && !x.hidden);
  if (!b || b.type !== "course") notFound();

  let price: { usdE8: string; source: "feed" | "pool"; feedAge: number } | null = null;
  try {
    const p = await getPrice();
    price = { usdE8: p.usdE8.toString(), source: p.source, feedAge: p.feedAge };
  } catch {
    price = null;
  }
  return (
    <main className="shell" data-theme={profile.page?.theme ?? "ichigo"} style={{ ["--shell-bg" as string]: "var(--page-bg)" }}>
      <PayForm
        slug={profile.slug}
        qieName={profile.qieName}
        payee={profile.payee}
        displayName={profile.page?.displayName || profile.slug}
        receiveQusdc={!!profile.page?.receiveQusdc}
        received={profile.received}
        title={b.title}
        subtitle={`${plural(b.lessons.length, "lesson")}. One payment, yours for good.`}
        amounts={[b.price]}
        initialCents={b.price}
        fixedAmount
        hideNote
        blockRef={blockRef(profile.payee, b.id)}
        price={price}
        returnPath={`/${profile.slug}/course/${b.id}/buy`}
      />
    </main>
  );
}
