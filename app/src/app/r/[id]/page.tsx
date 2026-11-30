import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { type Address, isAddressEqual, zeroAddress } from "viem";
import { CopyButton } from "@/components/CopyButton";
import { Icon } from "@/components/Icon";
import { GiftBox } from "@/components/GiftBox";
import { Mochi } from "@/components/Mochi";
import { checkoutAbi, receiptsAbi } from "@/lib/abi";
import { BaseError, ContractFunctionRevertedError, type Hex, parseEventLogs } from "viem";
import { publicClient } from "@/lib/chain";
import { ADDR, CHAIN, QUSDC_DECIMALS } from "@/lib/config";
import { timeAgo } from "@/lib/format";
import { formatQie, formatUsd } from "@/lib/price";
import { db } from "@/server/db";
import { receiptRow, syncReceipts, TRUSTED_SOURCES } from "@/server/indexer";
import { labelFor, nameFor, slugOf } from "@/server/labels";
import { getSession } from "@/server/session";
import { orderRef, packRef, safeReturnUrl, blockRef } from "@/lib/blocks";
import { pageByWallet } from "@/server/pages";
import { LEVELS } from "@/lib/levels";
import { badgesOf, supportOf } from "@/server/supporters";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Receipt" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string; back?: string; order?: string }> };

function amountText(token: Address, amount: bigint): string {
  if (token === zeroAddress) return `${formatQie(amount)} QIE`;
  return `${(Number(amount) / 10 ** QUSDC_DECIMALS).toFixed(2)} QUSDC`;
}

export default async function ReceiptPage({ params, searchParams }: Props) {
  const [{ id: raw }, q] = await Promise.all([params, searchParams]);
  if (!/^[0-9]{1,12}$/.test(raw)) notFound();
  const id = BigInt(raw);

  // The receipt itself is read from the chain, never from our own database.
  let r;
  try {
    r = await publicClient.readContract({ address: ADDR.receipts, abi: receiptsAbi, functionName: "get", args: [id] });
  } catch (e) {
    // "No such receipt" is an answer from the chain. Anything else means the chain could not be reached, and
    // saying "not found" then would be untrue: let the error screen say so instead.
    if (e instanceof ContractFunctionRevertedError || (e instanceof BaseError && e.walk((x) => x instanceof ContractFunctionRevertedError))) notFound();
    throw e;
  }
  if (!TRUSTED_SOURCES.some((s) => isAddressEqual(s, r.source))) notFound();

  await syncReceipts(0).catch(() => undefined);
  const row = receiptRow(Number(id));
  const stored = db().prepare("SELECT body, reply, private, anonymous, hidden FROM notes WHERE receipt_id = ?").get(Number(id)) as
    | { body: string; reply: string; private: number; anonymous: number; hidden: number }
    | undefined;
  // The two people in the payment always see everything about it. Everyone else sees what the payer made public.
  const viewer = (await getSession())?.wallet;
  const involved = !!viewer && (isAddressEqual(viewer, r.payer) || isAddressEqual(viewer, r.payee));
  const note = stored && stored.body && (involved || (!stored.private && !stored.hidden)) ? stored : undefined;
  const unnamed = !!stored?.anonymous && !involved;

  // Parts of this payment that the payee's own terms sent to co-payees or to a referrer, read from the transaction.
  let shares: { to: string; amount: bigint; affiliate: boolean }[] = [];
  // Who paid the network cost: a QIE Wallet user sends the transaction themselves; for everyone else our relayer does.
  let payerSentIt = false;
  if (row) {
    try {
      const tx = await publicClient.getTransactionReceipt({ hash: row.tx_hash as Hex });
      payerSentIt = isAddressEqual(tx.from, r.payer);
      shares = parseEventLogs({ abi: checkoutAbi, logs: tx.logs, eventName: "Shared" })
        .filter((l) => l.args.receiptId === id)
        .map((l) => ({ to: l.args.to, amount: l.args.amount, affiliate: l.args.affiliate }));
    } catch {
      shares = [];
    }
  }
  const shared = shares.reduce((n, x) => n + x.amount, 0n);
  const fresh = q.new === "1";
  // If this payment bought something, the receipt leads back to it.
  // After a hosted checkout: a way back to the app that sent the payer here, named by its address so the payer
  // sees where they are going. Shown only for the order this receipt really paid.
  let shop: { href: string; host: string } | null = null;
  const back = safeReturnUrl(q.back);
  if (back && q.order && /^[A-Za-z0-9_-]{1,64}$/.test(q.order) && r.ref === orderRef(r.payee, q.order)) {
    back.searchParams.set("receipt", id.toString());
    back.searchParams.set("order", q.order);
    shop = { href: back.toString(), host: back.host };
  }
  const bought = pageByWallet(r.payee)?.blocks.find((b) => b.type === "product" && blockRef(r.payee, b.id) === r.ref);
  // Just after paying, the payer is told if this payment took them up a level with this person.
  let levelUp: { level: number; name: string } | null = null;
  if (fresh && viewer && isAddressEqual(viewer, r.payer) && row) {
    const before = supportOf(r.payer, r.payee, row.id - 1).standing;
    const after = supportOf(r.payer, r.payee, row.id).standing;
    if (after.level > before.level) levelUp = { level: after.level, name: after.name };
  }
  // People the payee publicly supports, as a suggestion of who else is worth a look.
  const alsoSupports = fresh ? (await badgesOf(r.payee)).filter((b) => b.slug && (!viewer || b.slug !== slugOf(viewer))).slice(0, 3) : [];
  const packFor = pageByWallet(r.payee)?.blocks.find((b) => b.type === "booking" && packRef(r.payee, b.id) === r.ref);
  const courseFor = pageByWallet(r.payee)?.blocks.find((b) => b.type === "course" && blockRef(r.payee, b.id) === r.ref);
  const ticketFor = pageByWallet(r.payee)?.blocks.find((b) => b.type === "event" && blockRef(r.payee, b.id) === r.ref);
  const payeeHandle = slugOf(r.payee);
  const payerLabel = unnamed ? "Someone kind" : labelFor(r.payer);
  const payeeLabel = labelFor(r.payee);
  // in sentences, the name the owner chose; the exact address-bar name stays in the "To" row
  const payeeName = nameFor(r.payee);
  const net = r.amount - r.fee;
  const cents = row?.usd_cents ?? 0;
  const feeCents = r.amount > 0n ? Number((BigInt(cents) * r.fee) / r.amount) : 0;

  return (
    <main className="shell" style={{ ["--shell-bg" as string]: fresh ? "var(--wash-pink)" : "var(--wash-lavender)" }}>
      <div className="screen" style={{ ["--screen-bg" as string]: fresh ? "var(--wash-pink)" : "var(--wash-lavender)", color: "var(--on-wash)", alignItems: "center" }}>
        {fresh ? (
          <>
            <span className="strong" lang="ja" style={{ fontSize: 14, letterSpacing: 3 }}>ありがとう</span>
            <div className="bob"><Mochi mood="love" size={150} title="Mochi hugging a heart" /></div>
            <div className="stack center pop" style={{ gap: 4, alignItems: "center" }}>
              <h1 className="display" style={{ fontSize: 34 }}>Paid! Yay!</h1>
              <p className="strong" style={{ fontSize: 16 }}>
                {cents > 0 ? formatUsd(cents) : amountText(r.token, r.amount)} reached {payeeName}
              </p>
            </div>
          </>
        ) : (
          <div className="row between" style={{ width: "100%" }}>
            <Link href={payeeHandle ? `/${payeeHandle}` : "/"} className="round-btn bg-cream" aria-label="Back"><Icon name="back" stroke={3} /></Link>
            <span className="strong" lang="ja" style={{ fontSize: 13, letterSpacing: 2 }}>レシート</span>
            <span style={{ width: 44 }} />
          </div>
        )}

        <section className="card bg-cream stack" style={{ width: "100%", borderRadius: 26, gap: 10, boxShadow: "0 6px 0 var(--ink)" }} aria-label="Receipt">
          <div className="row between">
            {fresh ? <h2 className="display" style={{ fontSize: 17 }}>Receipt No. {raw}</h2> : <h1 className="display" style={{ fontSize: 17, margin: 0 }}>Receipt No. {raw}</h1>}
            <span className="pill bg-mint">on the QIE chain</span>
          </div>
          <div className="stack" style={{ gap: 7 }}>
            <div className="kv"><span>From</span><span data-testid="payer">{payerLabel}</span></div>
            <div className="kv"><span>To</span><span data-testid="payee">{payeeLabel}</span></div>
            <div className="kv"><span>Paid</span><span data-testid="amount">{amountText(r.token, r.amount)}{cents > 0 ? ` (about ${formatUsd(cents)})` : ""}</span></div>
            <div className="kv"><span>{payeeName} received</span><span>{amountText(r.token, net - shared)}{cents > 0 && shared === 0n ? ` (about ${formatUsd(cents - feeCents)})` : ""}</span></div>
            {shares.map((x) => (
              <div key={x.to} className="kv" data-testid="share"><span>{x.affiliate ? "Referred by" : "Shared with"} {labelFor(x.to)}</span><span>{amountText(r.token, x.amount)}</span></div>
            ))}
            <div className="kv"><span>Fee</span><span>{amountText(r.token, r.fee)}</span></div>
            <div className="kv"><span>Network cost</span><span>{payerSentIt ? "paid by the payer's wallet" : "paid by us"}</span></div>
            <div className="kv"><span>When</span><span>{timeAgo(Number(r.time))}</span></div>
            {note && <div className="kv"><span>{note.private ? "Private note" : "Note"}</span><span style={{ overflowWrap: "anywhere" }}>{note.body}</span></div>}
          </div>
          <div className="divider" />
          <p className="small" style={{ color: "#6b4a63" }}>Proof anyone can check</p>
          {row ? (
            <>
              <div className="row" style={{ background: "#fff", border: "var(--line-thin)", borderRadius: 14, padding: "4px 4px 4px 12px" }}>
                <span className="mono grow" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{row.tx_hash}</span>
                <CopyButton text={row.tx_hash} />
              </div>
              <a href={`${CHAIN.explorer}/tx/${row.tx_hash}`} target="_blank" rel="noopener noreferrer" className="row small strong" style={{ justifyContent: "center", minHeight: 44 }}>
                <Icon name="search" size={16} stroke={2.800} /> Check it yourself on the QIE explorer
              </a>
              <Link href={`/r/${raw}/invoice`} className="row small strong" style={{ justifyContent: "center", minHeight: 36 }}>Invoice for this payment</Link>
            </>
          ) : (
            <p className="small">This receipt is on the chain. Its transaction link will appear here in a moment.</p>
          )}
        </section>

        {fresh && (
          <div className="card flat row" style={{ width: "100%", borderRadius: 20 }}>
            <span className="icon-tile bg-butter"><Icon name="star" size={20} /></span>
            <span className="small" style={{ fontSize: 13.5 }}>{bought ? `You bought “${bought.title}”. This receipt is your key to it.` : `Your payment is now on ${payeeName}'s thank-you wall.`}</span>
          </div>
        )}

        {(bought || courseFor) && <GiftBox receiptId={Number(id)} />}
        {levelUp && (
          <div className="card bg-butter row" style={{ width: "100%", borderRadius: 22 }} role="status" data-testid="level-up">
            <Mochi mood="joy" size={56} />
            <div className="stack" style={{ gap: 2 }}>
              <span className="display" style={{ fontSize: 17 }}>You are now a {levelUp.name} of {payeeName}!</span>
              <span className="small">Level {levelUp.level} of {LEVELS.length}. Your level opens posts and boards made for supporters.</span>
            </div>
          </div>
        )}
        {fresh && alsoSupports.length > 0 && (
          <section className="card stack" style={{ width: "100%", borderRadius: 22, gap: 6 }} aria-label="Recommended" data-testid="recommended">
            <span className="small strong">{payeeName} supports these people. You might like them too.</span>
            <div className="row wrap" style={{ gap: 6 }}>
              {alsoSupports.map((b) => <Link key={b.slug} href={`/${b.slug}`} className="pill bg-cream" style={{ textDecoration: "none", minHeight: 34 }}>{b.who}</Link>)}
            </div>
          </section>
        )}

        <div className="stack push" style={{ width: "100%", gap: 10 }}>
          {packFor && payeeHandle && (
            <Link href={`/${payeeHandle}/book/${packFor.id}`} className="btn primary big block">Book your sessions</Link>
          )}
          {courseFor && payeeHandle && (
            <Link href={`/${payeeHandle}/course/${courseFor.id}`} className="btn primary big block">Start the course</Link>
          )}
          {ticketFor && payeeHandle && (
            <Link href={`/${payeeHandle}/e/${ticketFor.id}`} className="btn primary big block">See your ticket</Link>
          )}
          {shop && (
            <a href={shop.href} className="btn primary big block" rel="noopener" data-testid="return">Return to {shop.host}</a>
          )}
          {bought && payeeHandle && (
            <Link href={`/${payeeHandle}/p/${bought.id}`} className="btn primary big block">Open what you bought</Link>
          )}
          {fresh ? (
            <>
              {!bought && !ticketFor && !courseFor && !packFor && <Link href="/start" className="btn butter big block">Get your own cute page</Link>}
              {payeeHandle && <Link href={`/${payeeHandle}`} className="btn ghost">Back to {payeeName}&apos;s page</Link>}
            </>
          ) : (
            payeeHandle && <Link href={`/${payeeHandle}`} className="btn primary block">Visit {payeeName}</Link>
          )}
        </div>
      </div>
    </main>
  );
}
