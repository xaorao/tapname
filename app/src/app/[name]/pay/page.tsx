import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PayForm } from "@/components/PayForm";
import { blockRef, tierRef } from "@/lib/blocks";
import { getPrice } from "@/lib/price";
import { lookup } from "@/server/profile";
import { membershipOf, seatsTaken } from "@/server/clubs";
import { guestsOf } from "@/server/events";
import { deliverableOf, saleState } from "@/server/products";
import { getSession } from "@/server/session";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ name: string }>; searchParams: Promise<{ block?: string; amount?: string; tier?: string; via?: string }> };

export const metadata: Metadata = { title: "Pay" };

export default async function PayPage({ params, searchParams }: Props) {
  const [{ name }, q] = await Promise.all([params, searchParams]);
  const r = await lookup(name);
  if ("redirect" in r) redirect(`${r.redirect}/pay`);
  if ("notFound" in r) notFound();
  const { profile } = r;

  const blocks = profile.page?.blocks.filter((b) => !b.hidden) ?? [];
  // Joining a club: the seat sets the price, and paying for several months at once is offered.
  const club = blocks.find((b) => b.id === q.block && b.type === "club");
  const seat = club?.type === "club" ? (club.tiers.find((t) => t.id === q.tier) ?? club.tiers[0]) : null;
  if (seat && club?.type === "club" && seat.limit > 0) {
    // A full seat takes no new members; someone who already holds it may still add months.
    const viewer = (await getSession())?.wallet ?? null;
    const mine = await membershipOf(viewer, profile.payee, club);
    if ((await seatsTaken(profile.payee, club))[seat.id] >= seat.limit && !(mine && mine.tierId === seat.id && !mine.trial)) {
      redirect(`/${profile.slug}/club/${club.id}`);
    }
  }
  // Blocks whose money is held, or paid in its own way, have their own screen. A pay link naming one goes there,
  // rather than quietly becoming a tip.
  const own = blocks.find((b) => b.id === q.block);
  const home: Partial<Record<string, string>> = {
    campaign: `/${profile.slug}/fund/${own?.id}/pledge${q.amount ? `?amount=${encodeURIComponent(q.amount)}` : ""}`,
    booking: `/${profile.slug}/book/${own?.id}`,
    ask: `/${profile.slug}/ask/${own?.id}`,
    commission: `/${profile.slug}/hire/${own?.id}`,
    course: `/${profile.slug}/course/${own?.id}/buy`,
  };
  if (own && home[own.type]) redirect(home[own.type]!);
  const ev = blocks.find((b) => b.id === q.block && b.type === "event");
  if (ev?.type === "event") {
    // A free event has nothing to pay; a full or finished one sells no more tickets.
    const going = (await guestsOf(profile.payee, ev)).length;
    if (ev.price === 0 || (ev.capacity > 0 && going >= ev.capacity) || Date.parse(ev.startsAt) < Date.now()) redirect(`/${profile.slug}/e/${ev.id}`);
  }
  const ticket = ev?.type === "event" ? ev : null;
  const payable = blocks.filter((b) => b.type === "tips" || b.type === "goal" || b.type === "product");
  const block = payable.find((b) => b.id === q.block) ?? payable.find((b) => b.type === "tips") ?? payable.find((b) => b.type !== "product");
  // A product has one price, set by its owner. Whatever the link says, the buyer is asked for that price.
  const product = block?.type === "product" ? block : null;
  if (product && !saleState(profile.payee, product).open) redirect(`/${profile.slug}/p/${product.id}`);
  // An extra the seller offers with this product: another of their products, bought in the same approval.
  const extra = product?.bump ? blocks.find((b) => b.id === product.bump && b.type === "product") : undefined;
  const bump =
    extra?.type === "product" && !extra.flexible && saleState(profile.payee, extra).open && deliverableOf(profile.payee, extra.id)
      ? { title: extra.title, cents: extra.price, ref: blockRef(profile.payee, extra.id) }
      : undefined;
  const months = seat ? [1, 3, 12].filter((m) => seat.price * m <= 50_000) : [];
  const amounts = ticket ? [ticket.price] : seat ? months.map((m) => seat.price * m) : product ? (product.flexible ? [product.price, product.price * 2, product.price * 5].filter((c) => c <= 50_000) : [product.price]) : block && (block.type === "tips" || block.type === "goal") ? block.amounts : [100, 300, 500];
  const blockId = block?.id ?? "direct";
  const asked = Number(q.amount);
  const initial = ticket
    ? ticket.price
    : seat
    ? amounts.includes(asked) ? asked : seat.price
    : product
    ? product.flexible && Number.isInteger(asked) && asked >= product.price && asked <= 50_000
      ? asked
      : product.price
    : Number.isInteger(asked) && asked >= 50 && asked <= 50_000
      ? asked
      : amounts[Math.min(1, amounts.length - 1)];

  let price: { usdE8: string; source: "feed" | "pool"; feedAge: number } | null = null;
  try {
    const p = await getPrice();
    price = { usdE8: p.usdE8.toString(), source: p.source, feedAge: p.feedAge };
  } catch {
    price = null;
  }

  // Whoever sent the buyer here. They are paid only if the seller has set an affiliate share for this product.
  let affiliate: `0x${string}` | undefined;
  if (q.via && product) {
    const sender = await lookup(q.via);
    if ("profile" in sender && sender.profile.payee.toLowerCase() !== profile.payee.toLowerCase()) affiliate = sender.profile.payee;
  }

  return (
    <main className="shell" data-theme={profile.page?.theme ?? "ichigo"} style={{ ["--shell-bg" as string]: "var(--page-bg)" }}>
      <PayForm
        slug={profile.slug}
        qieName={profile.qieName}
        verifiedPerson={profile.verifiedPerson}
        payee={profile.payee}
        displayName={profile.page?.displayName || profile.slug}
        receiveQusdc={!!profile.page?.receiveQusdc}
        received={profile.received}
        title={ticket ? `Ticket: ${ticket.title}` : seat && club ? `${club.title}: ${seat.name}` : (block?.title ?? `Send ${profile.slug} money`)}
        subtitle={seat ? `${seat.perks ? `${seat.perks}. ` : ""}One month is about thirty days. Nothing renews by itself.` : undefined}
        amountLabels={seat ? Object.fromEntries(months.map((m) => [seat.price * m, m === 1 ? "1 month" : `${m} months`])) : undefined}
        amounts={amounts}
        initialCents={initial}
        blockRef={ticket ? blockRef(profile.payee, ticket.id) : seat && club ? tierRef(profile.payee, club.id, seat.id) : blockRef(profile.payee, blockId)}
        blockId={ticket ? ticket.id : seat && club ? `${club.id}&tier=${seat.id}` : affiliate && q.via ? `${blockId}&via=${encodeURIComponent(q.via)}` : blockId}
        affiliate={affiliate}
        bump={bump}
        noCustom={!!seat}
        fixedAmount={!!ticket || (!!product && !product.flexible)}
        minCents={product?.price}
        codeFor={product ? { owner: profile.payee, blockId: product.id } : undefined}
        hideNote={!!product || !!seat || !!ticket}
        price={price}
      />
    </main>
  );
}
