import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PayForm } from "@/components/PayForm";
import { orderRef, safeReturnUrl } from "@/lib/blocks";
import { formatUsd, getPrice } from "@/lib/price";
import { lookup } from "@/server/profile";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

type Props = { params: Promise<{ name: string }>; searchParams: Promise<{ amount?: string; order?: string; back?: string; label?: string }> };

/**
 * Hosted checkout for other apps. An app sends its customer here with an amount, its own order id and a return
 * address. The customer pays the named owner through the same checkout as every other payment; the receipt
 * carries a reference made from the payee and the order id, which the app checks before handing anything over.
 */
export default async function CheckoutPage({ params, searchParams }: Props) {
  const [{ name }, q] = await Promise.all([params, searchParams]);
  const cents = Number(q.amount);
  const order = q.order ?? "";
  if (!Number.isInteger(cents) || cents < 50 || cents > 50_000 || !/^[A-Za-z0-9_-]{1,64}$/.test(order)) notFound();
  const r = await lookup(name);
  if ("redirect" in r) redirect(`${r.redirect}/checkout?${new URLSearchParams(q as Record<string, string>).toString()}`);
  if ("notFound" in r) notFound();
  const { profile } = r;
  const back = safeReturnUrl(q.back);
  const label = (q.label ?? "").replace(/[<>]/g, "").slice(0, 60);

  let price: { usdE8: string; source: "feed" | "pool"; feedAge: number } | null = null;
  try {
    const p = await getPrice();
    price = { usdE8: p.usdE8.toString(), source: p.source, feedAge: p.feedAge };
  } catch {
    price = null;
  }
  const self = new URLSearchParams({ amount: String(cents), order, ...(back ? { back: back.toString() } : {}), ...(label ? { label } : {}) }).toString();
  const who = profile.page?.displayName || profile.slug;
  return (
    <main className="shell" data-theme={profile.page?.theme ?? "ichigo"} style={{ ["--shell-bg" as string]: "var(--page-bg)" }}>
      <PayForm
        slug={profile.slug}
        qieName={profile.qieName}
        payee={profile.payee}
        displayName={who}
        receiveQusdc={!!profile.page?.receiveQusdc}
        received={profile.received}
        title={label || `Pay ${who} ${formatUsd(cents).replace(".00", "")}`}
        subtitle={`Order ${order}${back ? ` · from ${back.host}` : ""}`}
        amounts={[cents]}
        initialCents={cents}
        fixedAmount
        hideNote
        blockRef={orderRef(profile.payee, order)}
        price={price}
        returnPath={`/${profile.slug}/checkout?${self}`}
        afterQuery={new URLSearchParams({ order, ...(back ? { back: back.toString() } : {}) }).toString()}
      />
    </main>
  );
}
