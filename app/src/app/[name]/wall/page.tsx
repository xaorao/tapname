import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Icon } from "@/components/Icon";
import { plural, timeAgo } from "@/lib/format";
import { formatUsd } from "@/lib/price";
import { publicWallOf, topSupporters, totalsOf } from "@/server/indexer";
import { labelFor } from "@/server/labels";
import { lookup } from "@/server/profile";
import { MyStanding } from "@/components/MyStanding";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Thank-you wall" };

const TINT = ["bg-mint", "bg-lavender", "bg-butter", "bg-pink-soft"];

/** Everyone who paid this person, read from the indexed copy of the chain. Every entry is a real payment. */
export default async function WallPage({ params, searchParams }: { params: Promise<{ name: string }>; searchParams: Promise<{ top?: string }> }) {
  const r = await lookup((await params).name);
  const period = (await searchParams).top === "7" ? 7 : (await searchParams).top === "30" ? 30 : 0;
  if ("redirect" in r) redirect(`${r.redirect}/wall`);
  if ("notFound" in r) notFound();
  const { profile } = r;
  const who = profile.page?.displayName || profile.slug;
  const totals = totalsOf(profile.payee);
  const top = topSupporters(profile.payee, 3, period ? Math.floor(Date.now() / 1000) - period * 86400 : 0);
  const wall = publicWallOf(profile.payee, 50);
  const name = (payer: string, anonymous: number | null) => (anonymous ? "Someone kind" : labelFor(payer));
  const podium = [top[1], top[0], top[2]];
  const heights = [66, 92, 50];

  return (
    <main className="shell" data-theme={profile.page?.theme ?? "ichigo"} style={{ ["--shell-bg" as string]: "var(--page-bg)" }}>
      <div className="screen" style={{ ["--screen-bg" as string]: "var(--page-bg)" }}>
        <div className="row">
          <Link href={`/${profile.slug}`} className="round-btn" aria-label={`Back to ${who}'s page`}><Icon name="back" stroke={3} /></Link>
          <div className="stack" style={{ gap: 0, minWidth: 0 }}>
            <span className="jp" lang="ja">ありがとうの かべ</span>
            <h1 className="display" style={{ fontSize: 23, overflowWrap: "anywhere" }}>{who}&apos;s thank-you wall</h1>
          </div>
        </div>
        <div className="row wrap" style={{ gap: 8 }}>
          <span className="pill bg-mint">every entry is a real payment</span>
          <span className="pill">{plural(totals.supporters, "person", "people")} · {plural(totals.payments, "payment")}</span>
        </div>

        <MyStanding owner={profile.payee} who={who} />
        <nav aria-label="Top supporters over" className="row" style={{ gap: 6 }}>
          {([[7, "7 days"], [30, "30 days"], [0, "All time"]] as const).map(([d, label]) => (
            <Link key={d} href={`/${profile.slug}/wall${d ? `?top=${d}` : ""}`} aria-current={period === d ? "true" : undefined} className={`pill ${period === d ? "bg-butter" : ""}`} style={{ textDecoration: "none", minHeight: 32 }}>{label}</Link>
          ))}
        </nav>
        {top.length === 0 && period > 0 && <p className="small muted center" data-testid="podium-empty">No support in the last {period} days yet.</p>}
        {top.length > 0 && (
          <div className="row" style={{ alignItems: "flex-end", justifyContent: "center", gap: 10, marginTop: 6 }} aria-label="Top supporters" data-testid="podium">
            {podium.map((s, i) =>
              s ? (
                <div key={s.payer} className="stack grow" style={{ alignItems: "center", gap: 4, maxWidth: 130 }}>
                  {i === 1 && (
                    <svg aria-hidden="true" width="30" height="22" viewBox="0 0 30 22"><path d="M3 19L1 5l8 6 6-9 6 9 8-6-2 14z" fill="#FFE8A3" stroke="#3B2A3A" strokeWidth="2.5" strokeLinejoin="round" /></svg>
                  )}
                  <span className={`icon-tile ${TINT[i]}`} style={{ width: i === 1 ? 56 : 46, height: i === 1 ? 56 : 46, borderRadius: "50%", fontSize: 17 }}>
                    {name(s.payer, s.anonymous).replace(/^0x/, "").slice(0, 1).toUpperCase()}
                  </span>
                  <span className="strong" style={{ fontSize: 12.5, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name(s.payer, s.anonymous)}</span>
                  <div className={`stack center ${i === 1 ? "bg-butter" : "bg-cream"}`} style={{ width: "100%", height: heights[i], borderRadius: "16px 16px 0 0", border: "var(--line)", borderBottom: 0, justifyContent: "center", gap: 0 }}>
                    <span className="display" style={{ fontSize: i === 1 ? 22 : 17 }}>{i === 1 ? 1 : i === 0 ? 2 : 3}</span>
                    <span className="strong" style={{ fontSize: 12 }}>{formatUsd(s.cents)}</span>
                  </div>
                </div>
              ) : (
                <div key={i} className="grow" style={{ maxWidth: 130 }} />
              ),
            )}
          </div>
        )}

        <section className={`card stack ${wall.length > 3 ? "grow" : ""}`} style={{ borderRadius: 24, gap: 12, marginTop: top.length > 0 ? -14 : 0, position: "relative" }} aria-label="Notes">
          <h2 className="strong" style={{ fontSize: 14 }}>Kind notes</h2>
          {wall.length === 0 && <p className="small muted">Nobody has paid {who} yet. Be the first.</p>}
          {wall.map((w, i) => (
            <div key={w.id} className="row" style={{ alignItems: "flex-start" }} data-testid="public-wall-entry">
              <span className={`icon-tile ${TINT[i % TINT.length]}`} style={{ borderRadius: "50%", width: 34, height: 34 }}>
                {name(w.payer, w.anonymous).replace(/^0x/, "").slice(0, 1).toUpperCase()}
              </span>
              <div className="stack" style={{ gap: 3, minWidth: 0 }}>
                <p style={{ fontSize: 13.5, fontWeight: 700, overflowWrap: "anywhere" }}>
                  <Link href={`/r/${w.id}`} className="strong">{name(w.payer, w.anonymous)}</Link> sent {formatUsd(w.usd_cents)}
                  {w.body ? <> · &ldquo;{w.body}&rdquo;</> : null}
                </p>
                {w.reply && <p className="pill bg-pink-soft" style={{ alignSelf: "flex-start", whiteSpace: "normal", borderRadius: "4px 14px 14px 14px" }}>{who}: {w.reply}</p>}
                <span className="small muted" style={{ fontSize: 11.5 }}>{timeAgo(w.time)}</span>
              </div>
            </div>
          ))}
        </section>

        <Link href={`/${profile.slug}/pay`} className="btn butter big block">Add your note</Link>
        <Link href={`/${profile.slug}/ledger`} className="btn ghost">See every payment in the public ledger</Link>
      </div>
    </main>
  );
}
