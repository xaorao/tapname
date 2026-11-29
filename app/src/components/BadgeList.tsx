import Link from "next/link";
import { LEVELS } from "@/lib/levels";
import { formatUsd } from "@/lib/price";

export type Badge = { who: string; slug: string | null; level: number; name: string; cents: number; months: number };

/** The people an account supports, each with the level reached. */
export function BadgeList({ badges, empty }: { badges: Badge[]; empty: string }) {
  if (badges.length === 0) return <p className="notice center">{empty}</p>;
  return (
    <div className="stack" style={{ gap: 8 }}>
      {badges.map((b) => {
        const inner = (
          <>
            <span className="icon-tile bg-butter" aria-hidden="true" style={{ fontFamily: "var(--font-display)", fontSize: 17 }}>{b.level}</span>
            <span className="stack grow" style={{ gap: 0, minWidth: 0 }}>
              <span className="strong" style={{ fontSize: 15, overflowWrap: "anywhere" }}>{b.name} of {b.who}</span>
              <span className="small muted" style={{ fontSize: 12 }}>
                Level {b.level} of {LEVELS.length} · {formatUsd(b.cents)} given{b.months > 1 ? ` · ${b.months} months in a row` : ""}
              </span>
            </span>
          </>
        );
        const style = { textDecoration: "none", borderRadius: 18, padding: "8px 12px", minHeight: 60 } as const;
        return b.slug ? (
          <Link key={b.who} href={`/${b.slug}`} className="card flat row" style={style} data-testid="badge">{inner}</Link>
        ) : (
          <div key={b.who} className="card flat row" style={style} data-testid="badge">{inner}</div>
        );
      })}
    </div>
  );
}
