import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PayForm } from "@/components/PayForm";
import { packRef } from "@/lib/blocks";
import { priceProp } from "@/server/price-prop";
import { lookup } from "@/server/profile";
import { plural } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Buy a package", robots: { index: false } };

/** Buying a package of sessions: one payment at the package price. Its receipt is what gives the sessions. */
export default async function PackPage({ params }: { params: Promise<{ name: string; block: string }> }) {
  const { name, block } = await params;
  const r = await lookup(name);
  if ("redirect" in r) redirect(`${r.redirect}/book/${block}/pack`);
  if ("notFound" in r) notFound();
  const { profile } = r;
  const b = profile.page?.blocks.find((x) => x.id === block && x.type === "booking" && !x.hidden);
  if (!b || b.type !== "booking" || b.packSessions < 2) notFound();
  const who = profile.page?.displayName || profile.slug;
  return (
    <main className="shell" data-theme={profile.page?.theme ?? "ichigo"} style={{ ["--shell-bg" as string]: "var(--page-bg)" }}>
      <PayForm
        slug={profile.slug}
        qieName={profile.qieName}
        payee={profile.payee}
        displayName={who}
        receiveQusdc={!!profile.page?.receiveQusdc}
        received={profile.received}
        title={`${plural(b.packSessions, "session")}: ${b.title}`}
        subtitle={`${b.minutes} minutes each. You pick the times afterwards. This goes straight to ${who}; it is not held.`}
        amounts={[b.packPrice]}
        initialCents={b.packPrice}
        fixedAmount
        hideNote
        blockRef={packRef(profile.payee, b.id)}
        price={await priceProp()}
        returnPath={`/${profile.slug}/book/${b.id}/pack`}
      />
    </main>
  );
}
