import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { EventTicket } from "@/components/EventTicket";
import { Icon } from "@/components/Icon";
import { LocalTime } from "@/components/LocalTime";
import { plural } from "@/lib/format";
import { formatUsd } from "@/lib/price";
import { lookup } from "@/server/profile";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ name: string; block: string }> };

async function load(p: Props["params"]) {
  const { name, block } = await p;
  const r = await lookup(name);
  if ("redirect" in r) redirect(`${r.redirect}/e/${block}`);
  if ("notFound" in r) notFound();
  const e = r.profile.page?.blocks.find((b) => b.id === block && b.type === "event" && !b.hidden);
  if (!e || e.type !== "event") notFound();
  return { profile: r.profile, e };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { e } = await load(params);
  return { title: e.title, description: e.body || undefined };
}

/** An event. A paid ticket is a receipt from the checkout; a free one is a place on the list. */
export default async function EventPage({ params }: Props) {
  const { profile, e } = await load(params);
  const who = profile.page?.displayName || profile.slug;
  const isLink = /^https?:\/\//i.test(e.place);
  return (
    <main className="shell" data-theme={profile.page?.theme ?? "ichigo"} style={{ ["--shell-bg" as string]: "var(--page-bg)" }}>
      <div className="screen" style={{ ["--screen-bg" as string]: "var(--page-bg)" }}>
        <div className="row between">
          <Link href={`/${profile.slug}`} className="round-btn" aria-label={`Back to ${who}'s page`}><Icon name="back" stroke={3} /></Link>
          <Link href={`/${profile.slug}`} className="pill" style={{ textDecoration: "none", padding: "4px 14px" }}>{who}</Link>
        </div>
        <div className="card bg-cream stack" style={{ borderRadius: 28, gap: 8, boxShadow: "0 6px 0 var(--ink)" }}>
          <span className="jp" lang="ja">イベント</span>
          <h1 className="display" style={{ fontSize: 25, overflowWrap: "anywhere" }}>{e.title}</h1>
          <p className="strong" style={{ fontSize: 15 }}><LocalTime iso={e.startsAt} long /></p>
          {e.place && (isLink ? <p className="small">Online. The link is on your ticket.</p> : <p className="small" style={{ overflowWrap: "anywhere" }}>{e.place}</p>)}
          <div className="row wrap" style={{ gap: 8 }}>
            <span className="pill bg-butter">{e.price === 0 ? "free" : formatUsd(e.price).replace(".00", "")}</span>
            {e.capacity > 0 && <span className="pill">{plural(e.capacity, "place")}</span>}
          </div>
        </div>
        {e.body && <p style={{ fontSize: 14.5, fontWeight: 700, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{e.body}</p>}
        <EventTicket owner={profile.payee} slug={profile.slug} blockId={e.id} price={e.price} place={e.place} past={Date.parse(e.startsAt) < Date.now() - 6 * 3600_000} />
      </div>
    </main>
  );
}
