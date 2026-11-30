import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CopyButton } from "@/components/CopyButton";
import { Icon } from "@/components/Icon";
import { Mochi } from "@/components/Mochi";
import { plural } from "@/lib/format";
import { formatUsd } from "@/lib/price";
import { lookup } from "@/server/profile";
import { recapOf } from "@/server/recap";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ name: string }>; searchParams: Promise<{ year?: string }> };

const yearOf = (raw?: string) => {
  const now = new Date().getUTCFullYear();
  const y = Number(raw);
  return Number.isInteger(y) && y >= 2024 && y <= now ? y : now;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const r = await lookup((await params).name);
  const who = "profile" in r ? r.profile.page?.displayName || r.profile.slug : "Someone";
  return { title: `${who}'s ${yearOf((await searchParams).year)}`, description: "A year of giving and receiving, counted from receipts on the QIE chain." };
}

/** A person's year: what they gave and what they received, worked out from receipts and made to be shared. */
export default async function RecapPage({ params, searchParams }: Props) {
  const r = await lookup((await params).name);
  if ("redirect" in r) redirect(`${r.redirect}/recap`);
  if ("notFound" in r) notFound();
  const { profile } = r;
  const who = profile.page?.displayName || profile.slug;
  const year = yearOf((await searchParams).year);
  const x = await recapOf(profile.payee, year);
  const quiet = x.gave.payments === 0 && x.got.payments === 0;
  return (
    <main className="shell" data-theme={profile.page?.theme ?? "ichigo"} style={{ ["--shell-bg" as string]: "var(--page-bg)" }}>
      <div className="screen" style={{ ["--screen-bg" as string]: "var(--page-bg)" }}>
        <div className="row between">
          <Link href={`/${profile.slug}`} className="round-btn" aria-label={`Back to ${who}'s page`}><Icon name="back" stroke={3} /></Link>
          <span className="pill">{year}</span>
        </div>
        <div className="stack" style={{ alignItems: "center", gap: 4, textAlign: "center" }}>
          <Mochi mood="joy" size={92} />
          <span className="jp" lang="ja">ことしの まとめ</span>
          <h1 className="display" style={{ fontSize: 28, overflowWrap: "anywhere" }}>{who}&apos;s {year}</h1>
        </div>
        {quiet && <p className="notice center">Nothing yet this year. It starts with one small payment.</p>}
        {x.gave.payments > 0 && (
          <section className="card bg-cream stack" style={{ borderRadius: 26, gap: 6 }} aria-label="Gave" data-testid="recap-gave">
            <span className="small strong">Gave</span>
            <span className="display" style={{ fontSize: 34 }}>{formatUsd(x.gave.cents)}</span>
            <span className="small strong">to {plural(x.gave.people, "person", "people")}, in {plural(x.gave.payments, "payment")}, across {plural(x.gave.months, "month")}</span>
            {x.gave.top && (
              <span className="pill bg-butter" style={{ alignSelf: "flex-start", whiteSpace: "normal" }}>
                Biggest fan of {x.gave.top.slug ? <Link href={`/${x.gave.top.slug}`} className="strong" style={{ marginLeft: 4 }}>{x.gave.top.who}</Link> : <strong style={{ marginLeft: 4 }}>{x.gave.top.who}</strong>} · {x.gave.top.level || `${formatUsd(x.gave.top.cents)} given`}
              </span>
            )}
          </section>
        )}
        {x.got.payments > 0 && (
          <section className="card bg-mint stack" style={{ borderRadius: 26, gap: 6 }} aria-label="Received" data-testid="recap-got">
            <span className="small strong">Received</span>
            <span className="display" style={{ fontSize: 34 }}>{formatUsd(x.got.cents)}</span>
            <span className="small strong">from {plural(x.got.people, "person", "people")}, in {plural(x.got.payments, "payment")}</span>
            {x.got.bestMonth && <span className="pill bg-cream" style={{ alignSelf: "flex-start" }}>Best month: {x.got.bestMonth}</span>}
          </section>
        )}
        <p className="small muted center">Counted from receipts on the QIE chain. Payments made without a name are left out of what was given.</p>
        <div className="stack push" style={{ gap: 8 }}>
          <CopyButton text={`/${profile.slug}/recap?year=${year}`} label="Copy the link to share" className="btn butter block" absolute />
          <Link href="/start" className="btn ghost">Make your own page</Link>
        </div>
      </div>
    </main>
  );
}
