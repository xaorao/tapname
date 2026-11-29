import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Icon } from "@/components/Icon";
import { ProductAccess } from "@/components/ProductAccess";
import { plural } from "@/lib/format";
import { formatUsd } from "@/lib/price";
import { buyersOf, deliverableOf, saleState } from "@/server/products";
import { lookup } from "@/server/profile";
import { checkoutAbi } from "@/lib/abi";
import { blockRef } from "@/lib/blocks";
import { publicClient } from "@/lib/chain";
import { ADDR } from "@/lib/config";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ name: string; block: string }>; searchParams?: Promise<{ via?: string }> };

async function load(p: Props["params"]) {
  const { name, block } = await p;
  const r = await lookup(name);
  if ("redirect" in r) redirect(`${r.redirect}/p/${block}`);
  if ("notFound" in r) notFound();
  const product = r.profile.page?.blocks.find((b) => b.id === block && b.type === "product" && !b.hidden);
  if (!product || product.type !== "product") notFound();
  return { profile: r.profile, product };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { product, profile } = await load(params);
  return { title: product.title, description: product.body || `From ${profile.page?.displayName ?? profile.slug}` };
}

/** One thing for sale. Buying it goes through the same checkout; the receipt is the key that opens it. */
export default async function ProductPage({ params, searchParams }: Props) {
  const { profile, product } = await load(params);
  const via = (await searchParams)?.via;
  const terms = await publicClient
    .readContract({ address: ADDR.checkout, abi: checkoutAbi, functionName: "termsOf", args: [profile.payee, blockRef(profile.payee, product.id)] })
    .catch(() => null);
  const affiliatePercent = terms ? terms.affiliateBps / 100 : 0;
  const who = profile.page?.displayName || profile.slug;
  const buyers = buyersOf(profile.payee, product.id);
  const sale = saleState(profile.payee, product);
  const ready = !!deliverableOf(profile.payee, product.id);
  const gives = { file: "A file to download", link: "A private link", text: "A private message", keys: "A licence key of your own", parcel: "A parcel sent to you" }[product.gives];

  return (
    <main className="shell" data-theme={profile.page?.theme ?? "ichigo"} style={{ ["--shell-bg" as string]: "var(--page-bg)" }}>
      <div className="screen" style={{ ["--screen-bg" as string]: "var(--page-bg)" }}>
        <div className="row between">
          <Link href={`/${profile.slug}`} className="round-btn" aria-label={`Back to ${who}'s page`}><Icon name="back" stroke={3} /></Link>
          <Link href={`/${profile.slug}`} className="pill" style={{ textDecoration: "none", padding: "4px 14px" }}>{who}</Link>
        </div>

        <div className="card bg-cream stack" style={{ borderRadius: 28, alignItems: "center", justifyContent: "center", minHeight: 190, gap: 10, boxShadow: "0 6px 0 var(--ink)" }} aria-hidden="true">
          <span className="icon-tile bg-lavender" style={{ width: 92, height: 92, borderRadius: 28, transform: "rotate(-6deg)", boxShadow: "var(--drop)" }}><Icon name="box" size={48} stroke={2} /></span>
          <span className="jp" lang="ja">おかいもの</span>
        </div>

        <div className="row between" style={{ alignItems: "flex-start" }}>
          <h1 className="display" style={{ fontSize: 24, overflowWrap: "anywhere" }}>{product.title}</h1>
          <span className="pill bg-butter display" style={{ fontSize: 19, padding: "4px 12px", borderWidth: 2.5, boxShadow: "var(--drop-sm)", transform: "rotate(4deg)" }} data-testid="price">{product.flexible ? "from " : ""}{formatUsd(product.price).replace(".00", "")}</span>
        </div>
        <div className="row wrap" style={{ gap: 8 }}>
          <span className="pill">{gives}</span>
          {product.detail && <span className="pill">{product.detail}</span>}
          <span className="pill">{buyers === 0 ? "be the first to buy" : `${plural(buyers, "buyer")}`}</span>
          {sale.left !== null && sale.open && <span className="pill bg-butter">{sale.left} left</span>}
        </div>
        {product.body && <p className="card flat" style={{ fontSize: 14.5, fontWeight: 700, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{product.body}</p>}

        <ProductAccess owner={profile.payee} slug={profile.slug} blockId={product.id} price={product.price} flexible={product.flexible} ready={ready} closed={sale.open ? null : sale.why === "ended" ? "This sale has ended." : "Sold out."} via={via && /^[a-z0-9.-]{3,70}$/.test(via) ? via : undefined} affiliatePercent={affiliatePercent} />
      </div>
    </main>
  );
}
