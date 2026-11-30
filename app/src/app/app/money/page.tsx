"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell, ScreenHeader } from "@/components/AppShell";
import type { Account } from "@/lib/account";
import { Icon } from "@/components/Icon";
import { Mochi } from "@/components/Mochi";
import { erc20Abi } from "@/lib/abi";
import { publicClient } from "@/lib/chain";
import { ADDR } from "@/lib/config";
import { plural, timeAgo } from "@/lib/format";
import { type Price, formatQie, formatUsd, getPrice, weiToCents } from "@/lib/price";
import { useDashboard } from "@/lib/useDashboard";

const BAR = ["var(--butter)", "var(--mint)", "var(--lavender)", "var(--pink)"];
const DAY = ["S", "M", "T", "W", "T", "F", "S"];

function Money({ account }: { account: Account }) {
  const { data, error } = useDashboard();
  const [balance, setBalance] = useState<bigint | null>(null);
  // dollars held as QUSDC, for instance from a page set to be paid in dollars (6 decimals)
  const [dollars, setDollars] = useState<bigint | null>(null);
  const [price, setPrice] = useState<Price | null>(null);

  useEffect(() => {
    let alive = true;
    const read = () => {
      publicClient.getBalance({ address: account.wallet }).then((b) => alive && setBalance(b)).catch(() => undefined);
      publicClient.readContract({ address: ADDR.qusdc, abi: erc20Abi, functionName: "balanceOf", args: [account.wallet] }).then((d) => alive && setDollars(d)).catch(() => undefined);
    };
    read();
    getPrice().then((p) => alive && setPrice(p)).catch(() => undefined);
    const t = setInterval(read, 4000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [account.wallet]);

  const weekCents = data?.week.reduce((s, d) => s + d.cents, 0) ?? 0;
  const max = Math.max(1, ...(data?.week.map((d) => d.cents) ?? [1]));

  return (
    <>
      <ScreenHeader jp="おこづかい" title="Your money" right={<Link href="/send" className="btn small mint">Send</Link>} />

      <section className="card bg-pink-soft stack" style={{ borderRadius: 28, gap: 4, boxShadow: "0 6px 0 var(--ink)", position: "relative", overflow: "hidden" }} aria-label="Balance">
        <span className="strong" style={{ fontSize: 13 }}>In your account now</span>
        <span className="display" style={{ fontSize: 38, lineHeight: 1.1 }} data-testid="balance">
          {balance === null ? "…" : price ? formatUsd(weiToCents(balance, price) + Number((dollars ?? 0n) / 10_000n)) : `${formatQie(balance)} QIE`}
        </span>
        <span className="small" data-testid="balance-parts">
          {balance === null
            ? ""
            : `${formatQie(balance)} QIE${dollars ? ` · $${(Number(dollars) / 1e6).toFixed(Number(dollars) % 10_000 === 0 ? 2 : 3)} in dollars (QUSDC)` : ""} · already yours, nothing to withdraw`}
        </span>
        <div style={{ position: "absolute", right: 12, top: 10 }}><Mochi mood="joy" size={70} /></div>
        <div className="row wrap" style={{ marginTop: 6, gap: 8, position: "relative" }}>
          <Link href="/add-money?back=/app/money" className="btn small">Add money</Link>
          <Link href="/send" className="btn small">Send or cash out</Link>
        </div>
      </section>

      <nav aria-label="More" className="more-grid">
        {(
          [
            ["/app/library", "box", "Bought", "What you paid for"],
            ["/app/deals", "lock", "Deals", "Held until delivery"],
            ["/app/groups", "person", "Split", "Shared costs"],
            ["/app/badges", "star", "Badges", "Who you support"],
            ["/app/feed", "heart", "Following", "What is new"],
            ...(account.page ? ([["/app/stats", "eye", "Statistics", "Views and clicks"], ["/app/developers", "link", "Developers", "Checkout, webhooks"]] as const) : []),
            ...(account.page?.blocks.some((b) => b.type === "club") ? ([["/app/members", "person", "Members", "In your club"]] as const) : []),
            ...(account.page?.blocks.some((b) => b.type === "product" && b.gives === "parcel") ? ([["/app/orders", "box", "Parcels", "Orders to post"]] as const) : []),
          ] as const
        ).map(([href, icon, label, hint]) => (
          <Link key={href} href={href} className="card flat row" style={{ textDecoration: "none", borderRadius: 18, padding: "8px 10px", gap: 8, minHeight: 56 }}>
            <span className="icon-tile bg-cream"><Icon name={icon} size={17} /></span>
            <span className="stack" style={{ gap: 0, minWidth: 0 }}>
              <span className="strong" style={{ fontSize: 14 }}>{label}</span>
              <span className="small muted" style={{ fontSize: 11.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{hint}</span>
            </span>
          </Link>
        ))}
      </nav>
      <a href="/api/history" download className="small strong" style={{ alignSelf: "center", minHeight: 32, display: "inline-flex", alignItems: "center" }}>Save your whole history as a file</a>

      <section className="card stack" style={{ borderRadius: 24, gap: 10 }} aria-label="This week">
        <div className="row between">
          <h2 className="strong" style={{ fontSize: 14 }}>Last 7 days</h2>
          <span className="display" style={{ fontSize: 16 }}>{formatUsd(weekCents)}</span>
        </div>
        <div className="row" style={{ alignItems: "flex-end", gap: 8, height: 96 }} role="img" aria-label={`Earnings by day for the last seven days, ${formatUsd(weekCents)} in total`}>
          {(data?.week ?? Array.from({ length: 7 }, (_, i) => ({ day: i, cents: 0, payments: 0 }))).map((d, i) => (
            <div key={d.day} className="stack grow" style={{ alignItems: "center", gap: 3, height: "100%", justifyContent: "flex-end" }}>
              <div title={formatUsd(d.cents)} style={{ width: "100%", maxWidth: 34, height: `${Math.max(8, (d.cents / max) * 74)}px`, borderRadius: 8, border: "var(--line)", background: d.cents ? BAR[i % BAR.length] : "transparent" }} />
              <span style={{ fontSize: 11, fontWeight: 900 }}>{data ? DAY[new Date(d.day * 1000).getUTCDay()] : ""}</span>
            </div>
          ))}
        </div>
        <div className="row wrap" style={{ gap: 8 }}>
          <span className="pill bg-butter">{plural(data?.totals.payments ?? 0, "payment")} ever</span>
          <span className="pill bg-mint">{plural(data?.totals.supporters ?? 0, "person", "people")}</span>
          <span className="pill bg-lavender">{formatUsd(data?.totals.cents ?? 0)} in all</span>
        </div>
      </section>

      <div className="stack grow">
        <h2 className="strong" style={{ fontSize: 14 }}>Just arrived</h2>
        {error && <p className="notice bad" role="alert">{error}</p>}
        {data && data.recent.length === 0 && (
          <p className="notice center">{account.page ? <>Nothing yet. <Link href="/app/share" className="strong">Share your page</Link> and the first treat will show up here.</> : <>Nobody has paid you yet. <Link href="/start" className="strong">Make a page</Link> so people can pay you by name.</>}</p>
        )}
        {data?.recent.slice(0, 4).map((r, i) => (
          <Link key={r.id} href={`/r/${r.id}`} className="card row" style={{ textDecoration: "none", borderRadius: 20, boxShadow: "0 4px 0 var(--ink)", padding: "8px 12px", minHeight: 60 }}>
            <span className={`icon-tile ${["bg-mint", "bg-lavender", "bg-butter", "bg-pink-soft"][i % 4]}`} style={{ borderRadius: "50%", width: 38, height: 38 }}>{r.who.replace(/^0x/, "").slice(0, 1).toUpperCase()}</span>
            <span className="stack grow" style={{ gap: 0, minWidth: 0 }}>
              <span className="strong" style={{ fontSize: 14 }}>{r.who} · {formatUsd(r.cents)}</span>
              <span className="small muted" style={{ fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.body || timeAgo(r.time)}</span>
            </span>
          </Link>
        ))}
        {data && data.recent.length > 4 && account.page && <Link href="/app/wall" className="btn ghost">See all on your wall</Link>}
      </div>
    </>
  );
}

export default function MoneyPage() {
  return <AppShell>{(a) => <Money account={a} />}</AppShell>;
}
