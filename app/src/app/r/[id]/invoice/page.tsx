import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { type Address, isAddressEqual, zeroAddress } from "viem";
import { PrintButton } from "@/components/PrintButton";
import { receiptsAbi } from "@/lib/abi";
import { blockRef } from "@/lib/blocks";
import { publicClient } from "@/lib/chain";
import { ADDR, CHAIN, PRODUCT, QUSDC_DECIMALS } from "@/lib/config";
import { formatQie, formatUsd } from "@/lib/price";
import { db } from "@/server/db";
import { receiptRow, syncReceipts, TRUSTED_SOURCES } from "@/server/indexer";
import { labelFor } from "@/server/labels";
import { pageByWallet } from "@/server/pages";
import { getSession } from "@/server/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Invoice", robots: { index: false } };

const money = (token: Address, amount: bigint) =>
  token === zeroAddress ? `${formatQie(amount, 4)} QIE` : `${(Number(amount) / 10 ** QUSDC_DECIMALS).toFixed(2)} QUSDC`;

/** A plain, printable invoice for one payment. Every figure on it is read from the chain. */
export default async function Invoice({ params }: { params: Promise<{ id: string }> }) {
  const { id: raw } = await params;
  if (!/^[0-9]{1,12}$/.test(raw)) notFound();
  let r;
  try {
    r = await publicClient.readContract({ address: ADDR.receipts, abi: receiptsAbi, functionName: "get", args: [BigInt(raw)] });
  } catch {
    notFound();
  }
  if (!TRUSTED_SOURCES.some((s) => isAddressEqual(s, r.source))) notFound();
  await syncReceipts(0).catch(() => undefined);
  const row = receiptRow(Number(raw));
  const viewer = (await getSession())?.wallet;
  const involved = !!viewer && (isAddressEqual(viewer, r.payer) || isAddressEqual(viewer, r.payee));
  const anon = (db().prepare("SELECT anonymous FROM notes WHERE receipt_id = ?").get(Number(raw)) as { anonymous: number } | undefined)?.anonymous;
  const item = pageByWallet(r.payee)?.blocks.find((b) => blockRef(r.payee, b.id) === r.ref);
  const cents = row?.usd_cents ?? 0;
  const date = new Date(Number(r.time) * 1000);
  const cell = { padding: "10px 0", borderBottom: "1px solid #d8cfd6", fontSize: 14 } as const;

  return (
    <main style={{ background: "#fff", color: "#241a23", minHeight: "100dvh", padding: "32px 20px", fontFamily: "var(--font-body)" }}>
      <div style={{ maxWidth: 720, margin: "0 auto", display: "flex", flexDirection: "column", gap: 22 }}>
        <div className="row between wrap" style={{ alignItems: "flex-start" }}>
          <div>
            <h1 style={{ fontSize: 30, fontWeight: 900 }}>Invoice</h1>
            <p style={{ fontSize: 14 }}>No. {raw} · {date.toISOString().slice(0, 10)}</p>
          </div>
          <div className="row wrap" data-print="hide">
            <Link href={`/r/${raw}`} style={{ fontWeight: 900, fontSize: 14 }}>Back to receipt</Link>
            <PrintButton />
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
          <div>
            <p style={{ fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: 1 }}>From (seller)</p>
            <p style={{ fontWeight: 900 }} data-testid="seller">{labelFor(r.payee)}</p>
            <p className="mono" style={{ overflowWrap: "anywhere" }}>{r.payee}</p>
          </div>
          <div>
            <p style={{ fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: 1 }}>To (buyer)</p>
            <p style={{ fontWeight: 900 }} data-testid="buyer">{anon && !involved ? "Name withheld by the buyer" : labelFor(r.payer)}</p>
            <p className="mono" style={{ overflowWrap: "anywhere" }}>{r.payer}</p>
          </div>
        </div>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={{ ...cell, textAlign: "left", fontWeight: 900 }}>Item</th>
              <th style={{ ...cell, textAlign: "right", fontWeight: 900 }}>Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style={cell} data-testid="item">{item ? item.title : "Payment"}</td>
              <td style={{ ...cell, textAlign: "right" }}>{money(r.token, r.amount)}</td>
            </tr>
            <tr>
              <td style={cell}>of which {PRODUCT.name} fee, taken from the seller&apos;s side</td>
              <td style={{ ...cell, textAlign: "right" }}>{money(r.token, r.fee)}</td>
            </tr>
            <tr>
              <td style={cell}>Seller received</td>
              <td style={{ ...cell, textAlign: "right" }}>{money(r.token, r.amount - r.fee)}</td>
            </tr>
            <tr>
              <td style={{ ...cell, fontWeight: 900, borderBottom: 0 }}>Total paid</td>
              <td style={{ ...cell, textAlign: "right", fontWeight: 900, borderBottom: 0 }}>
                {money(r.token, r.amount)}{cents > 0 ? ` (about ${formatUsd(cents)} when paid)` : ""}
              </td>
            </tr>
          </tbody>
        </table>
        <div style={{ fontSize: 13, lineHeight: 1.6 }}>
          <p><strong>Paid</strong> on {CHAIN.name} (chain {CHAIN.id}) at {date.toISOString().replace("T", " ").slice(0, 19)} UTC.</p>
          {row && <p className="mono" style={{ overflowWrap: "anywhere" }}>Transaction {row.tx_hash}</p>}
          <p>This invoice is generated from the public record of the payment. The dollar figure is an estimate at the time of payment; the amount in the token is exact. No tax is calculated or collected by {PRODUCT.name}.</p>
        </div>
      </div>
      <style>{`@media print { [data-print="hide"] { display: none !important; } }`}</style>
    </main>
  );
}
