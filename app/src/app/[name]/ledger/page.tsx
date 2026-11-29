import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { zeroAddress } from "viem";
import { Icon } from "@/components/Icon";
import { CHAIN, QUSDC_DECIMALS } from "@/lib/config";
import { plural } from "@/lib/format";
import { formatQie, formatUsd } from "@/lib/price";
import { db } from "@/server/db";
import { type ReceiptRow, totalsOf } from "@/server/indexer";
import { labelFor } from "@/server/labels";
import { lookup } from "@/server/profile";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Public ledger" };

const amount = (r: ReceiptRow) =>
  r.token === zeroAddress ? `${formatQie(BigInt(r.amount))} QIE` : `${(Number(r.amount) / 10 ** QUSDC_DECIMALS).toFixed(2)} QUSDC`;

/**
 * Every payment this account has received through the product, newest first, each linking to its receipt.
 * It is a copy of what is on the chain, laid out for people; the chain itself is linked for anyone who wants it.
 */
export default async function LedgerPage({ params }: { params: Promise<{ name: string }> }) {
  const r = await lookup((await params).name);
  if ("redirect" in r) redirect(`${r.redirect}/ledger`);
  if ("notFound" in r) notFound();
  const { profile } = r;
  const who = profile.page?.displayName || profile.slug;
  const totals = totalsOf(profile.payee);
  const rows = db()
    .prepare("SELECT r.*, COALESCE(n.anonymous, 0) AS anon FROM receipts r LEFT JOIN notes n ON n.receipt_id = r.id WHERE r.payee = ? ORDER BY r.id DESC LIMIT 500")
    .all(profile.payee.toLowerCase()) as (ReceiptRow & { anon: number })[];

  return (
    <main className="shell">
      <div className="screen">
        <div className="row">
          <Link href={`/${profile.slug}`} className="round-btn" aria-label={`Back to ${who}'s page`}><Icon name="back" stroke={3} /></Link>
          <div className="stack" style={{ gap: 0, minWidth: 0 }}>
            <span className="jp" lang="ja">だいちょう</span>
            <h1 className="display" style={{ fontSize: 23, overflowWrap: "anywhere" }}>{who}&apos;s public ledger</h1>
          </div>
        </div>
        <div className="row wrap" style={{ gap: 8 }}>
          <span className="pill bg-mint">{plural(totals.payments, "payment")}</span>
          <span className="pill bg-butter">{formatUsd(totals.cents)} received</span>
          <span className="pill">{plural(totals.supporters, "person", "people")}</span>
        </div>
        <p className="notice">
          Each line is a real payment with a receipt on the QIE chain. Money goes straight to {who}&apos;s own account, so there is no balance held by us to show.
          What {who} does with it afterwards is on the chain too:{" "}
          <a href={`${CHAIN.explorer}/address/${profile.payee}`} target="_blank" rel="noopener noreferrer" className="strong">see the account on the explorer</a>.
        </p>
        <div className="stack grow" style={{ gap: 8 }}>
          {rows.length === 0 && <p className="small muted center">No payments yet.</p>}
          {rows.map((x) => (
            <Link key={x.id} href={`/r/${x.id}`} className="card flat row between" style={{ textDecoration: "none", borderRadius: 16, padding: "8px 12px" }} data-testid="ledger-row">
              <span className="stack" style={{ gap: 0, minWidth: 0 }}>
                <span className="small strong">No. {x.id} · {x.anon ? "Someone kind" : labelFor(x.payer)}</span>
                <span className="small muted" style={{ fontSize: 11.5 }}>{new Date(x.time * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC</span>
              </span>
              <span className="stack" style={{ gap: 0, alignItems: "flex-end" }}>
                <span className="small strong">{amount(x)}</span>
                <span className="small muted" style={{ fontSize: 11.5 }}>about {formatUsd(x.usd_cents)}</span>
              </span>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
