import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PayForm } from "@/components/PayForm";
import { blockRef } from "@/lib/blocks";
import { priceProp } from "@/server/price-prop";
import { lookup } from "@/server/profile";
import { plural } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ask a question" };

/** A paid question. The money waits in escrow; the answer is revealed when the asker releases it. */
export default async function AskPage({ params }: { params: Promise<{ name: string; block: string }> }) {
  const { name, block } = await params;
  const r = await lookup(name);
  if ("redirect" in r) redirect(`${r.redirect}/ask/${block}`);
  if ("notFound" in r) notFound();
  const { profile } = r;
  const b = profile.page?.blocks.find((x) => x.id === block && x.type === "ask" && !x.hidden);
  if (!b || b.type !== "ask") notFound();
  const who = profile.page?.displayName || profile.slug;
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
        amounts={[b.price]}
        initialCents={b.price}
        fixedAmount
        blockRef={blockRef(profile.payee, b.id)}
        price={await priceProp()}
        returnPath={`/${profile.slug}/ask/${b.id}`}
        noteLabel="Your question"
        noteRequired
        escrow={{
          cancelBy: 0,
          releaseAt: 0,
          expiresAt,
          terms: [
            `${who} has ${plural(b.days, "day")} to answer.`,
            "When the answer is ready, you release the payment to read it.",
            `No answer in ${plural(b.days, "day")}, or ${who} declines: you get all of it back.`,
            "If you never open the answer, the money returns to you at the end of that time.",
          ],
        }}
      />
    </main>
  );
}
