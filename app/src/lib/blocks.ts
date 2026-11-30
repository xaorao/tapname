import { z } from "zod";
import { type Address, type Hex, encodePacked, keccak256 } from "viem";

// The pages forbid evaluating text as code. Without this, the validation library tests whether it may, the browser
// refuses, and some browsers log that refusal as an error on every page.
z.config({ jitless: true });

/**
 * A page is a list of blocks. Every block that takes money uses the same checkout and produces the same receipt;
 * a block never brings its own payment path.
 */
const base = { id: z.string().regex(/^[a-z0-9]{6,16}$/), hidden: z.boolean().default(false) };
const title = z.string().trim().min(1).max(60);
const ADDRESS = "That does not look like a web address. It starts with https:// and has a dot, like https://shop.example";
const url = z.string().trim().url({ message: ADDRESS }).max(300).refine((u) => /^https?:\/\//i.test(u), ADDRESS);
/**
 * A link block's address. Empty while it is being written, so a half-made block never stops the rest of the page from
 * saving; a block without one is simply not shown on the public page.
 */
const linkUrl = z.preprocess((v) => (typeof v === "string" && /^\s*(https?:\/\/)?\s*$/i.test(v) ? "" : v), z.union([z.literal(""), url]));

export const tipsBlock = z.object({
  ...base,
  type: z.literal("tips"),
  title,
  /** Suggested amounts in US cents. */
  amounts: z.array(z.number().int().min(50).max(50_000)).min(1).max(4),
  /** The creator's own word for one unit ("coffee", "treat"). With it, the first amount is the price of one. */
  unit: z.string().trim().max(16).default(""),
});
export const goalBlock = z.object({
  ...base,
  type: z.literal("goal"),
  title,
  /** What the goal is for, in the owner's words. */
  body: z.string().trim().max(200).default(""),
  /** Target in US cents. */
  target: z.number().int().min(100).max(100_000_00),
  amounts: z.array(z.number().int().min(50).max(50_000)).min(1).max(4).default([300, 1000, 2500]),
});
export const linkBlock = z.object({ ...base, type: z.literal("link"), title, url: linkUrl });
export const textBlock = z.object({ ...base, type: z.literal("text"), title, body: z.string().trim().max(600).default("") });

export const productBlock = z.object({
  ...base,
  type: z.literal("product"),
  title,
  body: z.string().trim().max(400).default(""),
  /** Price in US cents. */
  price: z.number().int().min(50).max(50_000),
  /** What the buyer gets. The thing itself is kept on the server and never sent with the page. */
  gives: z.enum(["file", "link", "text", "keys", "parcel"]).default("file"),
  /** Pay what you want: the price is the least a buyer may pay. */
  flexible: z.boolean().default(false),
  /** Shown to buyers before paying, such as "PDF, 24 pages". */
  detail: z.string().trim().max(60).default(""),
  /** Most buyers. 0 means no limit. */
  limit: z.number().int().min(0).max(1_000_000).default(0),
  /** When the sale ends, as an ISO date-time in UTC, or empty for no end. */
  endsAt: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\.000Z$/).default(""),
  /** Another of the seller's products offered as an extra on the pay screen, by block id, or empty. */
  bump: z.string().regex(/^$|^[a-z0-9]{6,16}$/).default(""),
});
export const tier = z.object({
  id: z.string().regex(/^[a-z0-9]{4,10}$/),
  name: z.string().trim().min(1).max(24),
  /** Price for one month, in US cents. */
  price: z.number().int().min(50).max(50_000),
  perks: z.string().trim().max(200).default(""),
  /** Most members this seat takes at once. 0 means no limit. */
  limit: z.number().int().min(0).max(100_000).default(0),
});
export const clubBlock = z.object({
  ...base,
  type: z.literal("club"),
  title,
  body: z.string().trim().max(300).default(""),
  /** One to three seats, cheapest first. A dearer seat includes everything a cheaper one has. */
  tiers: z.array(tier).min(1).max(3),
  /** Days of the cheapest seat a newcomer may try for free, once. 0 means no trial. */
  trialDays: z.number().int().min(0).max(30).default(0),
});
export const postBlock = z.object({
  ...base,
  type: z.literal("post"),
  title,
  /** Shown to everyone. The rest of the post is kept on the server and sent only to those allowed to read it. */
  preview: z.string().trim().max(300).default(""),
  /** Who may read the whole post: "" for everyone; "level:N" for supporters at that level or above; "<club block id>:<tier id>" for members at that seat or above. */
  audience: z.string().regex(/^$|^level:[1-5]$|^[a-z0-9]{6,16}:[a-z0-9]{4,10}$/).default(""),
});
export const bookingBlock = z.object({
  ...base,
  type: z.literal("booking"),
  title,
  body: z.string().trim().max(300).default(""),
  /** Price of one session in US cents. */
  price: z.number().int().min(50).max(50_000),
  minutes: z.number().int().min(10).max(480).default(30),
  /** Start times the owner offers, as ISO date-times in UTC. */
  slots: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\.000Z$/)).max(80).default([]),
  /** The buyer may cancel for a full refund until this many hours before the start. */
  cancelHours: z.number().int().min(0).max(168).default(24),
  /** A package: this many sessions for `packPrice`, booked one at a time. Fewer than 2 means no package. */
  packSessions: z.number().int().min(0).max(20).default(0),
  /** Price of the whole package in US cents. */
  packPrice: z.number().int().min(0).max(50_000).default(0),
});
export const askBlock = z.object({
  ...base,
  type: z.literal("ask"),
  title,
  body: z.string().trim().max(300).default(""),
  /** Price of one answer in US cents. */
  price: z.number().int().min(50).max(50_000),
  /** Days the owner has to answer before the buyer is refunded. */
  days: z.number().int().min(1).max(30).default(7),
});
export const eventBlock = z.object({
  ...base,
  type: z.literal("event"),
  title,
  body: z.string().trim().max(400).default(""),
  /** Start, as an ISO date-time in UTC. */
  startsAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\.000Z$/),
  /** Where: a place in words, or a link for an online event. */
  place: z.string().trim().max(200).default(""),
  /** The city, so the event can be found by people nearby. Empty for an online event or one not to be listed by place. */
  city: z.string().trim().max(40).regex(/^[^<>]*$/).default(""),
  /** Ticket price in US cents. 0 is a free event. */
  price: z.number().int().min(0).max(50_000).refine((c) => c === 0 || c >= 50, "A paid ticket costs at least $0.50"),
  /** Most tickets. 0 means no limit. */
  capacity: z.number().int().min(0).max(100_000).default(0),
});
/** A stamp card: every payment of at least `per` is a stamp; a full card is exchanged for the reward, once. */
export const stampsBlock = z.object({
  ...base,
  type: z.literal("stamps"),
  title,
  /** The smallest payment, in US cents, that earns a stamp. */
  per: z.number().int().min(50).max(50_000),
  /** Stamps that fill the card. */
  need: z.number().int().min(2).max(20),
  /** What a full card is exchanged for, in the owner's words. */
  reward: z.string().trim().min(1).max(80),
});
/** An all-or-nothing campaign. The goal and end time are fixed on the chain when the owner starts it. */
export const campaignBlock = z.object({
  ...base,
  type: z.literal("campaign"),
  title,
  body: z.string().trim().max(600).default(""),
  /** The goal in US cents, turned into QIE at the price when the campaign is started. */
  goal: z.number().int().min(500).max(10_000_000),
  /** When pledging ends, as an ISO date-time in UTC. */
  endsAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.000Z$/),
  amounts: z.array(z.number().int().min(50).max(50_000)).min(1).max(4).default([500, 1500, 5000]),
  /** What a backer gets for pledging at least an amount. With rewards, these are the amounts offered. */
  rewards: z
    .array(
      z.object({
        /** The smallest pledge, in US cents at the price when the campaign started, that earns this reward. */
        amount: z.number().int().min(50).max(50_000),
        title: z.string().trim().min(1).max(60),
        /** How many backers can have it. 0: no limit. */
        limit: z.number().int().min(0).max(100_000).default(0),
      }),
    )
    .max(4)
    .default([]),
});

/**
 * Which reward a pledge earns: the dearest one it reaches. Amounts are compared in QIE, using the rate fixed when
 * the campaign started (its goal in QIE over its goal in cents), so a later price change cannot move anyone's reward.
 * A pledge within 2% under an amount still counts, because the pay screen rounds to a hundredth of a QIE.
 */
export function rewardFor(pledgedWei: bigint, goalWei: bigint, goalCents: number, rewards: { amount: number }[]): number {
  let best = -1;
  rewards.forEach((r, i) => {
    const need = (BigInt(r.amount) * goalWei * 98n) / (BigInt(goalCents) * 100n);
    if (pledgedWei >= need && (best < 0 || r.amount > rewards[best].amount)) best = i;
  });
  return best;
}
/** A course: lessons read in order, bought once. A lesson can be a free preview, or open some days after buying. */
export const courseBlock = z.object({
  ...base,
  type: z.literal("course"),
  title,
  body: z.string().trim().max(400).default(""),
  /** Price in US cents. */
  price: z.number().int().min(50).max(50_000),
  lessons: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z0-9]{4,10}$/),
        title: z.string().trim().min(1).max(60),
        /** Readable by anyone, as a sample of the course. */
        free: z.boolean().default(false),
        /** Opens this many days after the reader bought the course. 0: at once. */
        afterDays: z.number().int().min(0).max(365).default(0),
      }),
    )
    .max(60)
    .default([]),
});
/**
 * A commission paid in steps. The buyer pays every step up front; each step is held on its own and reaches the
 * seller only when the buyer releases it, after seeing that step's work. Unreleased steps return to the buyer.
 */
export const commissionBlock = z.object({
  ...base,
  type: z.literal("commission"),
  title,
  body: z.string().trim().max(400).default(""),
  stages: z
    .array(z.object({ title: z.string().trim().min(1).max(60), price: z.number().int().min(50).max(50_000) }))
    .min(2)
    .max(4),
  /** Days the seller has to deliver every step before unreleased money returns to the buyer. */
  days: z.number().int().min(1).max(90).default(30),
});

/** The reference of one step of a commission. */
export function stageRef(payee: Address, blockId: string, index: number): Hex {
  return keccak256(encodePacked(["string", "address", "string", "uint8"], ["tapname:stage:", payee, blockId, index]));
}

/** A board where the owner and their people write to each other. Who may come in is set like a post's audience. */
export const boardBlock = z.object({
  ...base,
  type: z.literal("board"),
  title,
  body: z.string().trim().max(300).default(""),
  /** "" for everyone; "level:N" for supporters at that level or above; "<club block id>:<tier id>" for members at that seat or above. */
  audience: z.string().regex(/^$|^level:[1-5]$|^[a-z0-9]{6,16}:[a-z0-9]{4,10}$/).default(""),
});
export const block = z.discriminatedUnion("type", [tipsBlock, linkBlock, textBlock, goalBlock, productBlock, clubBlock, postBlock, bookingBlock, askBlock, eventBlock, stampsBlock, campaignBlock, courseBlock, boardBlock, commissionBlock]);
export const blocks = z.array(block).max(40);

export type Block = z.infer<typeof block>;
export type TipsBlock = z.infer<typeof tipsBlock>;
export type GoalBlock = z.infer<typeof goalBlock>;
export type ProductBlock = z.infer<typeof productBlock>;
export type ClubBlock = z.infer<typeof clubBlock>;
export type PostBlock = z.infer<typeof postBlock>;
export type Tier = z.infer<typeof tier>;
export type BookingBlock = z.infer<typeof bookingBlock>;
export type AskBlock = z.infer<typeof askBlock>;
export type EventBlock = z.infer<typeof eventBlock>;
export type StampsBlock = z.infer<typeof stampsBlock>;
export type CampaignBlock = z.infer<typeof campaignBlock>;
export type CourseBlock = z.infer<typeof courseBlock>;
export type BoardBlock = z.infer<typeof boardBlock>;
export type CommissionBlock = z.infer<typeof commissionBlock>;
export type BlockType = Block["type"];

export const THEMES = ["ichigo", "matcha", "fuji", "soda"] as const;
export type Theme = (typeof THEMES)[number];

export const pageUpdate = z.object({
  displayName: z.string().trim().max(40),
  bio: z.string().trim().max(160),
  theme: z.enum(THEMES),
  blocks,
  /** Words sent back automatically on the wall to everyone who pays. Empty: no automatic reply. */
  autoThanks: z.string().trim().max(200).optional(),
  /** Show the total received on the public page. Off unless the owner turns it on. */
  showEarnings: z.boolean(),
  /** Be paid in dollars (QUSDC): payers with QIE have it swapped inside the payment, up to the checkout's limit. */
  receiveQusdc: z.boolean().optional(),
  /** Appear in Discover. On unless the owner turns it off. Set from its own screen, so the builder never sends it. */
  listed: z.boolean().optional(),
});
export type PageUpdate = z.infer<typeof pageUpdate>;

export function newBlockId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => (b % 36).toString(36)).join("") + Date.now().toString(36).slice(-4);
}

/** The on-chain reference for a payment to one block of one account's page. */
export function blockRef(payee: Address, blockId: string): Hex {
  return keccak256(encodePacked(["string", "address", "string"], ["tapname:block:", payee, blockId]));
}

/** The on-chain reference for paying for one seat of one club. */
export function tierRef(payee: Address, blockId: string, tierId: string): Hex {
  return keccak256(encodePacked(["string", "address", "string", "string"], ["tapname:club:", payee, blockId, tierId]));
}

/** The on-chain reference for one start time of one booking block. */
export function slotRef(payee: Address, blockId: string, slot: string): Hex {
  return keccak256(encodePacked(["string", "address", "string", "string"], ["tapname:slot:", payee, blockId, slot]));
}

/** The on-chain reference for paying one money request. */
/** The reference of a payment for another app's order: the same order to the same payee always gives the same value. */
export function orderRef(payee: Address, order: string): Hex {
  return keccak256(encodePacked(["string", "address", "string"], ["tapname:order:", payee, order]));
}

/** Where a payer may be sent back to after a hosted checkout: an https address, or http on this machine for testing. */
export function safeReturnUrl(raw: string | undefined): URL | null {
  if (!raw || raw.length > 500) return null;
  try {
    const u = new URL(raw);
    const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
    if (u.username || u.password) return null;
    return u.protocol === "https:" || (u.protocol === "http:" && local) ? u : null;
  } catch {
    return null;
  }
}

/** The reference of a payment for a package of sessions on a booking block. */
export function packRef(payee: Address, blockId: string): Hex {
  return keccak256(encodePacked(["string", "address", "string"], ["tapname:pack:", payee, blockId]));
}

export function requestRef(id: string): Hex {
  return keccak256(encodePacked(["string", "string"], ["tapname:request:", id]));
}

export function defaultBlocks(): Block[] {
  return [{ id: newBlockId(), type: "tips", title: "Send me a treat", amounts: [100, 300, 500], unit: "", hidden: false }];
}
