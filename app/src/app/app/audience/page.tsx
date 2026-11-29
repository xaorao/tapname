"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AppShell, ScreenHeader } from "@/components/AppShell";
import { api } from "@/lib/account";
import { plural, timeAgo } from "@/lib/format";
import { formatUsd } from "@/lib/price";

type Person = { who: string; slug: string | null; cents: number; payments: number; last: number; level: string; follows: boolean; member: boolean };
const FILTERS = [
  ["all", "Everyone"],
  ["paid", "Paid"],
  ["members", "Members"],
  ["followers", "Followers"],
  ["quiet", "Quiet 30 days"],
] as const;
type Filter = (typeof FILTERS)[number][0];

/** Everyone who paid or follows, with what they gave and when they were last seen. The list can be saved as a file. */
function Audience() {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  useEffect(() => {
    api<{ people: Person[] }>("/api/stats?what=audience").then((r) => setPeople(r.people)).catch(() => setPeople([]));
  }, []);
  const shown = useMemo(() => {
    const cutoff = Date.now() / 1000 - 30 * 86_400;
    return (people ?? []).filter((p) => (filter === "paid" ? p.payments > 0 : filter === "members" ? p.member : filter === "followers" ? p.follows : filter === "quiet" ? p.payments > 0 && p.last < cutoff : true));
  }, [people, filter]);

  return (
    <>
      <ScreenHeader back="/app/stats" jp="みんな" title="Your audience" />
      <div role="radiogroup" aria-label="Show" className="row wrap" style={{ gap: 6 }}>
        {FILTERS.map(([id, label]) => (
          <button key={id} type="button" role="radio" aria-checked={filter === id} className={`pill ${filter === id ? "bg-butter" : ""}`} style={{ minHeight: 34, cursor: "pointer" }} onClick={() => setFilter(id)}>{label}</button>
        ))}
      </div>
      {people && <p className="small muted" data-testid="audience-count">{plural(shown.length, "person", "people")}</p>}
      <div className="stack" style={{ gap: 8 }}>
        {people && shown.length === 0 && <p className="notice center">Nobody here yet.</p>}
        {shown.map((p, i) => {
          const inner = (
            <>
              <span className="stack grow" style={{ gap: 0, minWidth: 0 }}>
                <span className="strong" style={{ fontSize: 15, overflowWrap: "anywhere" }}>{p.who}</span>
                <span className="small muted" style={{ fontSize: 12 }}>
                  {p.level}{p.member ? " · member" : ""}{p.follows ? " · follows you" : ""} · {timeAgo(p.last)}
                </span>
              </span>
              <span className="stack" style={{ gap: 0, alignItems: "flex-end" }}>
                <span className="small strong">{formatUsd(p.cents)}</span>
                <span className="small muted" style={{ fontSize: 12 }}>{plural(p.payments, "payment")}</span>
              </span>
            </>
          );
          const style = { textDecoration: "none", borderRadius: 16, padding: "8px 12px" } as const;
          return p.slug ? (
            <Link key={i} href={`/${p.slug}`} className="card flat row" style={style} data-testid="person">{inner}</Link>
          ) : (
            <div key={i} className="card flat row" style={style} data-testid="person">{inner}</div>
          );
        })}
      </div>
      <a href="/api/stats?what=audience.csv" download className="btn butter block push">Save the whole list as a file</a>
    </>
  );
}

export default function AudiencePage() {
  return <AppShell tabs={false} needsPage>{() => <Audience />}</AppShell>;
}
