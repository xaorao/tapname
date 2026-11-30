import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Mochi } from "@/components/Mochi";
import { PayForm } from "@/components/PayForm";
import { DeclineRequest } from "@/components/DeclineRequest";
import { requestRef } from "@/lib/blocks";
import { formatUsd, getPrice } from "@/lib/price";
import { syncReceipts } from "@/server/indexer";
import { labelFor, slugOf } from "@/server/labels";
import { pageByWallet } from "@/server/pages";
import { requestById } from "@/server/requests";
import { receiptsAbi } from "@/lib/abi";
import { publicClient } from "@/lib/chain";
import { ADDR } from "@/lib/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Money request", robots: { index: false } };

/** A request for money, opened from its link. Paying it goes through the same checkout as everything else. */
export default async function RequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-z0-9]{10}$/.test(id)) notFound();
  await syncReceipts(0).catch(() => undefined);
  const request = requestById(id);
  if (!request) notFound();
  const page = pageByWallet(request.wallet);
  const who = page?.displayName || labelFor(request.wallet);
  const slug = slugOf(request.wallet);

  if (request.status !== "open") {
    return (
      <main className="shell">
        <div className="screen" style={{ alignItems: "center", justifyContent: "center", textAlign: "center" }}>
          <Mochi mood={request.status === "paid" ? "joy" : "sleepy"} size={120} />
          <h1 className="display" style={{ fontSize: 26 }}>
            {request.status === "paid" ? "This request was paid" : request.status === "declined" ? "This request was declined" : "This request was cancelled"}
          </h1>
          <p style={{ fontWeight: 700 }}>{who} asked for {formatUsd(request.cents)}{request.note ? ` for “${request.note}”` : ""}.</p>
          {request.status === "paid" && request.receiptId && <Link href={`/r/${request.receiptId}`} className="btn primary block">See the receipt</Link>}
          {slug && <Link href={`/${slug}`} className="btn ghost">Visit {who}</Link>}
        </div>
      </main>
    );
  }

  let price: { usdE8: string; source: "feed" | "pool"; feedAge: number } | null = null;
  try {
    const p = await getPrice();
    price = { usdE8: p.usdE8.toString(), source: p.source, feedAge: p.feedAge };
  } catch {
    price = null;
  }
  const received = await publicClient
    .readContract({ address: ADDR.receipts, abi: receiptsAbi, functionName: "receivedCount", args: [ADDR.checkout, request.wallet] })
    .catch(() => 0n);

  return (
    <main className="shell" data-theme={page?.theme ?? "ichigo"} style={{ ["--shell-bg" as string]: "var(--page-bg)" }}>
      <PayForm
        slug={slug ?? ""}
        qieName={null}
        payee={request.wallet}
        displayName={who}
        receiveQusdc={!!page?.receiveQusdc}
        received={Number(received)}
        title={`${who} asks for ${formatUsd(request.cents).replace(".00", "")}`}
        subtitle={request.note ? `“${request.note}”` : undefined}
        amounts={[request.cents]}
        initialCents={request.cents}
        fixedAmount
        blockRef={requestRef(request.id)}
        price={price}
        returnPath={`/q/${request.id}`}
      />
      <DeclineRequest id={request.id} who={who} />
    </main>
  );
}
