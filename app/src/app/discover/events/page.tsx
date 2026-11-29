import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { LocalTime } from "@/components/LocalTime";
import { formatUsd } from "@/lib/price";
import { upcomingEvents } from "@/server/discover";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Events", description: "Events from people on Tapname, by city." };

/** Upcoming events from pages listed in Discover, soonest first, with a filter by city. */
export default async function EventsPage({ searchParams }: { searchParams: Promise<{ city?: string }> }) {
  const city = ((await searchParams).city ?? "").trim().slice(0, 40);
  const { events, cities } = upcomingEvents(city);
  return (
    <main className="shell">
      <div className="screen">
        <div className="row">
          <Link href="/discover" className="round-btn" aria-label="Back to Discover"><Icon name="back" stroke={3} /></Link>
          <div className="stack" style={{ gap: 0 }}>
            <span className="jp" lang="ja">イベント</span>
            <h1 className="display" style={{ fontSize: 24 }}>Events</h1>
          </div>
        </div>
        <form action="/discover/events" className="row" role="search">
          <input className="input grow" type="search" name="city" defaultValue={city} placeholder="City, or leave empty for everywhere" aria-label="City" maxLength={40} />
          <button type="submit" className="btn small primary">Show</button>
        </form>
        {cities.length > 0 && (
          <nav className="row wrap" style={{ gap: 6 }} aria-label="Cities">
            <Link href="/discover/events" aria-current={!city ? "true" : undefined} className={`pill ${!city ? "bg-butter" : ""}`} style={{ textDecoration: "none", minHeight: 32 }}>Everywhere</Link>
            {cities.map((c) => (
              <Link key={c} href={`/discover/events?city=${encodeURIComponent(c)}`} aria-current={city.toLowerCase() === c.toLowerCase() ? "true" : undefined} className={`pill ${city.toLowerCase() === c.toLowerCase() ? "bg-butter" : ""}`} style={{ textDecoration: "none", minHeight: 32 }}>{c}</Link>
            ))}
          </nav>
        )}
        <div className="stack" style={{ gap: 8 }}>
          {events.length === 0 && <p className="notice center">{city ? `No upcoming events in "${city}".` : "No upcoming events yet."}</p>}
          {events.map((e) => (
            <Link key={`${e.slug}-${e.id}`} href={`/${e.slug}/e/${e.id}`} className="card flat stack" style={{ textDecoration: "none", borderRadius: 20, gap: 2, padding: "10px 14px" }} data-testid="event-listing">
              <span className="small muted" style={{ fontSize: 12 }}><LocalTime iso={e.startsAt} />{e.city ? ` · ${e.city}` : e.online ? " · online" : ""}</span>
              <span className="strong" style={{ fontSize: 15.5, overflowWrap: "anywhere" }}>{e.title}</span>
              <span className="small">by {e.who} · {e.price === 0 ? "free" : formatUsd(e.price).replace(".00", "")}</span>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
