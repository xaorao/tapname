import Link from "next/link";
import type { Address } from "viem";
import type { Block, Theme } from "@/lib/blocks";
import { plural } from "@/lib/format";
import { formatUsd } from "@/lib/price";
import { FollowButton } from "./FollowButton";
import { Icon } from "./Icon";
import { Mochi } from "./Mochi";
import { Seen } from "./Seen";
import { StampCard } from "./StampCard";

export type WallItem = { id: number; who: string; cents: number; body: string | null; reply: string | null };

export type PublicPageProps = {
  slug: string;
  qieName: string | null;
  verifiedPerson?: boolean;
  payee: Address;
  displayName: string;
  bio: string;
  theme: Theme;
  blocks: Block[];
  received: number;
  supporters: number;
  wall: WallItem[];
  /** How much each goal block has raised so far, by block id. */
  raised: Record<string, { cents: number; supporters: number }>;
  /** Total received, shown only when the owner chose to show it. */
  earnedCents: number | null;
  /** Whether this account has a page that can be followed. */
  canFollow?: boolean;
  /** When true, links do nothing: used for the live preview inside the builder. */
  preview?: boolean;
  /** Shown to the page's own owner. */
  ownerBar?: React.ReactNode;
};

const TILE = ["bg-lavender", "bg-butter", "bg-mint", "bg-pink-soft"];

/** A date as a person would say it, the same for every reader: "Dec 8". The event's own page gives the exact local time. */
const dayText = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** A person's page as everyone sees it. One component for the real page and for the builder's preview. */
export function PublicPage(p: PublicPageProps) {
  const visible = p.blocks.filter((b) => !b.hidden);
  const payHref = (blockId: string, cents?: number) =>
    p.preview ? "#" : `/${p.slug}/pay?block=${blockId}${cents ? `&amount=${cents}` : ""}`;
  return (
    <div data-theme={p.theme} className="screen" style={{ padding: 0, gap: 0, ["--screen-bg" as string]: "var(--paper)" }}>
      <div style={{ background: "var(--page-bg)", borderBottom: "var(--line)", padding: "18px 20px 58px", position: "relative" }}>
        <div className="row between">
          {p.ownerBar ?? <span />}
          {!p.preview && (
            <Link href="/" className="pill" style={{ textDecoration: "none" }} aria-label="What is this?">
              tapname
            </Link>
          )}
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, marginTop: -48, padding: "0 20px", position: "relative" }}>
        <div
          style={{ width: 96, height: 96, borderRadius: "50%", background: "var(--lavender)", border: "var(--line)", boxShadow: "var(--drop)", display: "flex", alignItems: "center", justifyContent: "center" }}
        >
          <Mochi size={68} title={`${p.displayName}'s picture`} />
        </div>
        <h1 className="display" style={{ fontSize: 26, textAlign: "center", overflowWrap: "anywhere" }}>
          {p.displayName || p.slug}
        </h1>
        <div className="row wrap" style={{ justifyContent: "center", gap: 6 }}>
          {p.qieName ? (
            <span className="pill bg-mint" title="This account owns this name on the QIE chain">
              <Icon name="check" size={13} stroke={3.400} /> {p.qieName}.qie · real name
            </span>
          ) : (
            <span className="pill">{p.slug}</span>
          )}
          {p.verifiedPerson && (
            <span className="pill bg-butter" data-testid="verified-person" title="QIE Pass says a checked person holds this account. We did not check, and we do not know who they are.">
              <Icon name="check" size={13} stroke={3.400} /> Verified person · QIE Pass
            </span>
          )}
        </div>
        {p.bio && (
          <p className="center strong" style={{ fontSize: 14.5, fontWeight: 700, padding: "0 16px", overflowWrap: "anywhere" }}>
            {p.bio}
          </p>
        )}
        {p.canFollow && !p.preview && <FollowButton owner={p.payee} who={p.displayName || p.slug} />}
        {p.canFollow && !p.preview && <Seen owner={p.payee} slug={p.slug} blockIds={visible.map((b) => b.id)} />}
        <p className="small muted center">
          {p.received === 0
            ? "No payments yet. Be the first."
            : `${plural(p.received, "payment")} received from ${plural(p.supporters, "person", "people")}`}
          {p.earnedCents !== null && p.received > 0 ? ` · ${formatUsd(p.earnedCents)} in all` : ""}
        </p>
      </div>

      <div className="stack" style={{ padding: "16px 20px 24px", gap: 14, flexGrow: 1 }}>
        {visible.length === 0 && <p className="notice center">This page has nothing on it yet.</p>}
        {visible.map((b, i) => {
          if (b.type === "tips") {
            return (
              <section key={b.id} className="card stack" style={{ borderRadius: 26, gap: 12, padding: 16 }} aria-label={b.title}>
                <div className="row between">
                  <h2 className="display" style={{ fontSize: 17 }}>{b.title}</h2>
                  <span className="jp" lang="ja">おやつ</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: `repeat(${b.amounts.length}, minmax(0, 1fr))`, gap: 10 }}>
                  {b.amounts.map((c, k) => {
                    // With the owner's own word, a button reads "3 coffees" when its price is a whole number of them.
                    const n = b.unit && c % b.amounts[0] === 0 ? c / b.amounts[0] : 0;
                    return (
                      <Link key={c} href={payHref(b.id, c)} className={`btn ${["butter", "accent", "mint", ""][k % 4]}`} style={{ minHeight: 52, padding: "4px 2px", fontSize: n ? 13.5 : 17, boxShadow: "var(--drop-sm)", flexDirection: "column", gap: 0, lineHeight: 1.15 }}>
                        {n ? <><span>{plural(n, b.unit)}</span><span style={{ fontFamily: "var(--font-body)", fontWeight: 900, fontSize: 12 }}>{formatUsd(c).replace(".00", "")}</span></> : formatUsd(c).replace(".00", "")}
                      </Link>
                    );
                  })}
                </div>
                <p className="small muted center">Goes straight to {p.displayName || p.slug}. No app to install.</p>
              </section>
            );
          }
          if (b.type === "goal") {
            const got = p.raised[b.id] ?? { cents: 0, supporters: 0 };
            const pct = Math.min(100, Math.round((got.cents / b.target) * 100));
            return (
              <section key={b.id} className="card stack" style={{ borderRadius: 26, gap: 10, padding: 16 }} aria-label={b.title}>
                <div className="row between">
                  <h2 className="display" style={{ fontSize: 17, overflowWrap: "anywhere" }}>{b.title}</h2>
                  <span className="jp" lang="ja">もくひょう</span>
                </div>
                {b.body && <p style={{ fontSize: 13.5, fontWeight: 700, overflowWrap: "anywhere" }}>{b.body}</p>}
                <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${pct}% of the goal`} style={{ height: 20, borderRadius: 999, background: "var(--surface)", border: "var(--line)", overflow: "hidden" }}>
                  <div style={{ width: `${pct}%`, height: "100%", background: "var(--accent)", borderRight: pct > 0 && pct < 100 ? "var(--line)" : undefined }} />
                </div>
                <p className="small" data-testid="goal-progress">
                  <strong>{formatUsd(got.cents)}</strong> of {formatUsd(b.target).replace(".00", "")} from {plural(got.supporters, "person", "people")}
                  {pct >= 100 ? " · goal reached!" : ""}
                </p>
                <div style={{ display: "grid", gridTemplateColumns: `repeat(${b.amounts.length}, minmax(0, 1fr))`, gap: 10 }}>
                  {b.amounts.map((c, k) => (
                    <Link key={c} href={payHref(b.id, c)} className={`btn ${["butter", "accent", "mint", ""][k % 4]}`} style={{ minHeight: 48, padding: 0, fontSize: 16, boxShadow: "var(--drop-sm)" }}>
                      {formatUsd(c).replace(".00", "")}
                    </Link>
                  ))}
                </div>
              </section>
            );
          }
          if (b.type === "product") {
            return (
              <Link key={b.id} href={p.preview ? "#" : `/${p.slug}/p/${b.id}`} className="card row" style={{ textDecoration: "none", minHeight: 64, padding: "8px 16px", boxShadow: "0 4px 0 var(--ink)", borderRadius: 20 }}>
                <span className="icon-tile bg-lavender"><Icon name="box" size={18} /></span>
                <span className="stack grow" style={{ gap: 0, minWidth: 0 }}>
                  <span className="strong" style={{ fontSize: 15.5, overflowWrap: "anywhere" }}>{b.title}</span>
                  {b.detail && <span className="small muted" style={{ fontSize: 12 }}>{b.detail}</span>}
                </span>
                <span className="display" style={{ fontSize: 15 }}>{formatUsd(b.price).replace(".00", "")}</span>
              </Link>
            );
          }
          if (b.type === "board") {
            return (
              <Link key={b.id} href={p.preview ? "#" : `/${p.slug}/board/${b.id}`} className="card row" style={{ textDecoration: "none", minHeight: 64, padding: "8px 16px", boxShadow: "0 4px 0 var(--ink)", borderRadius: 20 }}>
                <span className="icon-tile bg-pink-soft"><Icon name="person" size={18} /></span>
                <span className="stack grow" style={{ gap: 0, minWidth: 0 }}>
                  <span className="strong" style={{ fontSize: 15.5, overflowWrap: "anywhere" }}>{b.title}</span>
                  <span className="small muted" style={{ fontSize: 12 }}>board · {b.audience ? (b.audience.startsWith("level:") ? "for supporters" : "for members") : "open to everyone"}</span>
                </span>
                <Icon name="next" size={18} />
              </Link>
            );
          }
          if (b.type === "course") {
            return (
              <Link key={b.id} href={p.preview ? "#" : `/${p.slug}/course/${b.id}`} className="card row" style={{ textDecoration: "none", minHeight: 64, padding: "8px 16px", boxShadow: "0 4px 0 var(--ink)", borderRadius: 20 }}>
                <span className="icon-tile bg-lavender"><Icon name="page" size={18} /></span>
                <span className="stack grow" style={{ gap: 0, minWidth: 0 }}>
                  <span className="strong" style={{ fontSize: 15.5, overflowWrap: "anywhere" }}>{b.title}</span>
                  <span className="small muted" style={{ fontSize: 12 }}>course · {plural(b.lessons.length, "lesson")}{b.lessons.some((l) => l.free) ? " · free preview" : ""}</span>
                </span>
                <span className="display" style={{ fontSize: 15 }}>{formatUsd(b.price).replace(".00", "")}</span>
              </Link>
            );
          }
          if (b.type === "campaign") {
            return (
              <Link key={b.id} href={p.preview ? "#" : `/${p.slug}/fund/${b.id}`} className="card bg-butter-soft stack" style={{ textDecoration: "none", borderRadius: 24, gap: 4, padding: 16 }}>
                <span className="row between">
                  <span className="display" style={{ fontSize: 16, overflowWrap: "anywhere" }}>{b.title}</span>
                  <span className="pill bg-mint">all or nothing</span>
                </span>
                {b.body && <span className="small" style={{ fontSize: 13.5, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>{b.body}</span>}
                <span className="small strong">Goal {formatUsd(b.goal).replace(".00", "")} · ends {dayText(b.endsAt)} · see progress</span>
              </Link>
            );
          }
          if (b.type === "stamps") return <StampCard key={b.id} owner={p.payee} slug={p.slug} block={b} preview={!!p.preview} />;
          if (b.type === "event") {
            return (
              <Link key={b.id} href={p.preview ? "#" : `/${p.slug}/e/${b.id}`} className="card row" style={{ textDecoration: "none", minHeight: 64, padding: "8px 16px", boxShadow: "0 4px 0 var(--ink)", borderRadius: 20 }}>
                <span className="icon-tile bg-pink-soft"><Icon name="star" size={18} /></span>
                <span className="stack grow" style={{ gap: 0, minWidth: 0 }}>
                  <span className="strong" style={{ fontSize: 15.5, overflowWrap: "anywhere" }}>{b.title}</span>
                  <span className="small muted" style={{ fontSize: 12 }}>{dayText(b.startsAt)} · event{b.city ? ` · ${b.city}` : ""}</span>
                </span>
                <span className="display" style={{ fontSize: 15 }}>{b.price === 0 ? "free" : formatUsd(b.price).replace(".00", "")}</span>
              </Link>
            );
          }
          if (b.type === "commission") {
            return (
              <Link key={b.id} href={p.preview ? "#" : `/${p.slug}/hire/${b.id}`} className="card row" style={{ textDecoration: "none", minHeight: 64, padding: "8px 16px", boxShadow: "0 4px 0 var(--ink)", borderRadius: 20 }}>
                <span className="icon-tile bg-butter"><Icon name="star" size={18} /></span>
                <span className="stack grow" style={{ gap: 0, minWidth: 0 }}>
                  <span className="strong" style={{ fontSize: 15.5, overflowWrap: "anywhere" }}>{b.title}</span>
                  <span className="small muted" style={{ fontSize: 12 }}>commission · paid in {b.stages.length} steps, each held until you approve it</span>
                </span>
                <span className="display" style={{ fontSize: 15 }}>{formatUsd(b.stages.reduce((n, x) => n + x.price, 0)).replace(".00", "")}</span>
              </Link>
            );
          }
          if (b.type === "booking" || b.type === "ask") {
            return (
              <Link key={b.id} href={p.preview ? "#" : `/${p.slug}/${b.type === "booking" ? "book" : "ask"}/${b.id}`} className="card row" style={{ textDecoration: "none", minHeight: 64, padding: "8px 16px", boxShadow: "0 4px 0 var(--ink)", borderRadius: 20 }}>
                <span className="icon-tile bg-mint"><Icon name={b.type === "booking" ? "calendar" : "note"} size={18} /></span>
                <span className="stack grow" style={{ gap: 0, minWidth: 0 }}>
                  <span className="strong" style={{ fontSize: 15.5, overflowWrap: "anywhere" }}>{b.title}</span>
                  <span className="small muted" style={{ fontSize: 12 }}>{b.type === "booking" ? `${b.minutes} minutes · money held safely until the session` : `answered in ${plural(b.days, "day")} or your money back`}</span>
                </span>
                <span className="display" style={{ fontSize: 15 }}>{formatUsd(b.price).replace(".00", "")}</span>
              </Link>
            );
          }
          if (b.type === "club") {
            return (
              <Link key={b.id} href={p.preview ? "#" : `/${p.slug}/club/${b.id}`} className="card bg-butter-soft stack" style={{ textDecoration: "none", borderRadius: 24, gap: 6, padding: 16 }}>
                <span className="row between">
                  <span className="display" style={{ fontSize: 17, overflowWrap: "anywhere" }}>{b.title}</span>
                  <span className="jp" lang="ja">クラブ</span>
                </span>
                {b.body && <span style={{ fontSize: 13.5, fontWeight: 700, overflowWrap: "anywhere" }}>{b.body}</span>}
                <span className="row wrap" style={{ gap: 6 }}>
                  {b.tiers.map((t) => <span key={t.id} className="pill">{t.name} · {formatUsd(t.price).replace(".00", "")}/mo</span>)}
                </span>
              </Link>
            );
          }
          if (b.type === "post") {
            return (
              <Link key={b.id} href={p.preview ? "#" : `/${p.slug}/post/${b.id}`} className="card flat stack" style={{ textDecoration: "none", borderRadius: 20, gap: 4 }}>
                <span className="row between">
                  <span className="strong" style={{ fontSize: 15, overflowWrap: "anywhere" }}>{b.title}</span>
                  {b.audience && <span className="pill bg-lavender"><Icon name="lock" size={12} stroke={3} /> {b.audience.startsWith("level:") ? "supporters" : "members"}</span>}
                </span>
                {b.preview && <span style={{ fontSize: 14, fontWeight: 700, overflowWrap: "anywhere" }}>{b.preview}</span>}
                <span className="small strong">Read it</span>
              </Link>
            );
          }
          if (b.type === "link") {
            // a link still being written has no address yet: nothing to open
            if (!b.url) return null;
            return (
              <a key={b.id} data-block={b.id} href={p.preview ? "#" : b.url} target={p.preview ? undefined : "_blank"} rel="noopener noreferrer nofollow" className="card row" style={{ textDecoration: "none", minHeight: 58, padding: "0 16px", boxShadow: "0 4px 0 var(--ink)", borderRadius: 20 }}>
                <span className={`icon-tile ${TILE[i % TILE.length]}`}><Icon name="link" size={18} /></span>
                <span className="strong grow" style={{ fontSize: 15.5, overflowWrap: "anywhere" }}>{b.title}</span>
                <Icon name="next" size={18} stroke={3} />
              </a>
            );
          }
          return (
            <section key={b.id} className="card flat stack" style={{ gap: 4, borderRadius: 20 }}>
              <h2 className="strong" style={{ fontSize: 15 }}>{b.title}</h2>
              {b.body && <p style={{ fontSize: 14, fontWeight: 700, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{b.body}</p>}
            </section>
          );
        })}

        {p.wall.length > 0 && (
          <section className="card flat bg-butter-soft stack" style={{ borderRadius: 20, gap: 8 }} aria-label="Thank-you wall">
            <div className="row between">
              <h2 className="strong" style={{ fontSize: 13.5 }}>Thank-you wall</h2>
              {p.preview ? <span className="jp" lang="ja">ありがとう</span> : <Link href={`/${p.slug}/wall`} className="small strong" style={{ minHeight: 32, display: "inline-flex", alignItems: "center" }}>See everyone</Link>}
            </div>
            {p.wall.slice(0, 3).map((w) => (
              <div key={w.id} className="stack" style={{ gap: 3 }}>
                <p style={{ fontSize: 13, fontWeight: 700, overflowWrap: "anywhere" }}>
                  <Link href={p.preview ? "#" : `/r/${w.id}`} className="strong">{w.who}</Link> sent {formatUsd(w.cents)}
                  {w.body ? `: "${w.body}"` : ""}
                </p>
                {w.reply && <p className="pill bg-pink-soft" style={{ alignSelf: "flex-start", whiteSpace: "normal", borderRadius: "4px 14px 14px 14px" }}>{w.reply}</p>}
              </div>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
