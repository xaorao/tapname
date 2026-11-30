import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Icon } from "@/components/Icon";
import { LocalTime } from "@/components/LocalTime";
import { PayForm } from "@/components/PayForm";
import { PackPanel } from "@/components/PackPanel";
import { slotRef } from "@/lib/blocks";
import { formatUsd } from "@/lib/price";
import { freeSlots } from "@/server/deals";
import { priceProp } from "@/server/price-prop";
import { lookup } from "@/server/profile";
import { plural } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Book a session" };

type Props = { params: Promise<{ name: string; block: string }>; searchParams: Promise<{ slot?: string }> };

/** Pick a time, then pay into escrow. The seller can collect only after the session time has passed. */
export default async function BookPage({ params, searchParams }: Props) {
  const [{ name, block }, q] = await Promise.all([params, searchParams]);
  const r = await lookup(name);
  if ("redirect" in r) redirect(`${r.redirect}/book/${block}`);
  if ("notFound" in r) notFound();
  const { profile } = r;
  const b = profile.page?.blocks.find((x) => x.id === block && x.type === "booking" && !x.hidden);
  if (!b || b.type !== "booking") notFound();
  const who = profile.page?.displayName || profile.slug;
  const free = await freeSlots(profile.payee, b);
  const slot = q.slot && free.includes(q.slot) ? q.slot : null;

  if (slot) {
    const start = Math.floor(Date.parse(slot) / 1000);
    const now = Math.floor(Date.now() / 1000);
    const cancelBy = Math.max(0, start - b.cancelHours * 3600);
    const releaseAt = start + 3600;
    const canCancel = cancelBy > now + 60;
    return (
      <main className="shell" data-theme={profile.page?.theme ?? "ichigo"} style={{ ["--shell-bg" as string]: "var(--page-bg)" }}>
        <PayForm
          slug={profile.slug}
          qieName={null}
          payee={profile.payee}
          displayName={who}
          received={profile.received}
          title={b.title}
          subtitle={<>{b.minutes} minutes · <LocalTime iso={slot} long /></>}
          amounts={[b.price]}
          initialCents={b.price}
          fixedAmount
          blockRef={slotRef(profile.payee, b.id, slot)}
          price={await priceProp()}
          returnPath={`/${profile.slug}/book/${b.id}?slot=${encodeURIComponent(slot)}`}
          noteLabel="What would you like from the session? (optional)"
          escrow={{
            cancelBy: canCancel ? cancelBy : 0,
            releaseAt,
            expiresAt: releaseAt + 30 * 86400,
            terms: [
              canCancel ? `You can cancel for a full refund until ${b.cancelHours === 0 ? "the start" : `${plural(b.cancelHours, "hour")} before the start`}.` : "This is too close to the start to cancel yourself.",
              `${who} can refund you at any time.`,
              `${who} can collect the payment from one hour after the start.`,
              "You can release it earlier yourself, from Your deals.",
            ],
          }}
        />
      </main>
    );
  }

  return (
    <main className="shell" style={{ ["--shell-bg" as string]: "var(--wash-mint)" }}>
      <div className="screen" style={{ ["--screen-bg" as string]: "var(--wash-mint)", color: "var(--on-wash)" }}>
        <div className="row">
          <Link href={`/${profile.slug}`} className="round-btn bg-cream" aria-label={`Back to ${who}'s page`}><Icon name="back" stroke={3} /></Link>
          <div className="stack" style={{ gap: 0, minWidth: 0 }}>
            <span className="jp" lang="ja">よやく</span>
            <h1 className="display" style={{ fontSize: 22, overflowWrap: "anywhere" }}>{b.title}</h1>
          </div>
        </div>
        <div className="row wrap" style={{ gap: 8 }}>
          <span className="pill">{b.minutes} minutes</span>
          <span className="pill bg-butter">{formatUsd(b.price).replace(".00", "")}</span>
          <span className="pill">with {who}</span>
        </div>
        {b.body && <p style={{ fontSize: 14, fontWeight: 700, overflowWrap: "anywhere" }}>{b.body}</p>}
        {b.packSessions >= 2 && b.packPrice >= 50 && <PackPanel owner={profile.payee} slug={profile.slug} block={b} />}
        <h2 className="strong" style={{ fontSize: 14 }}>Pick a time <span style={{ fontWeight: 700 }}>(shown in your own time zone)</span></h2>
        {free.length === 0 ? (
          <p className="notice">No times are open right now. Check back later.</p>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
            {free.map((s) => (
              <Link key={s} href={`/${profile.slug}/book/${b.id}?slot=${encodeURIComponent(s)}`} className="btn bg-cream" style={{ minHeight: 60, fontFamily: "var(--font-body)", fontWeight: 900, fontSize: 14, padding: "6px 8px" }} data-testid="slot">
                <LocalTime iso={s} />
              </Link>
            ))}
          </div>
        )}
        <section className="card bg-cream stack push" style={{ borderRadius: 22, gap: 8 }}>
          <div className="row">
            <span className="icon-tile bg-lavender"><Icon name="lock" size={18} /></span>
            <span className="display" style={{ fontSize: 15 }}>Your money waits in a locked box</span>
          </div>
          <p className="small" style={{ fontSize: 13 }}>
            It goes to {who} only after the session time. Cancel up to {b.cancelHours === 0 ? "the start" : `${plural(b.cancelHours, "hour")} before`} and it all comes back. Nobody, including us, can open the box.
          </p>
        </section>
      </div>
    </main>
  );
}
