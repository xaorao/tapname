import "server-only";
import { NextResponse } from "next/server";
import { CHAIN } from "@/lib/config";
import { HttpError } from "./http";
import type { ReceiptRow } from "./indexer";

/**
 * The public API. Everything it returns is already public on the chain, so any site may call it from a browser.
 * It never returns notes, names people chose to hide, or anything tied to a signed-in session.
 */
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Cache-Control": "no-store" };

export const preflight = () => new NextResponse(null, { status: 204, headers: CORS });

export async function publicJson(fn: () => Promise<unknown>) {
  try {
    return NextResponse.json(await fn(), { headers: CORS });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    return NextResponse.json({ error: e instanceof HttpError ? e.message : "Something went wrong." }, { status, headers: CORS });
  }
}

export type PublicReceipt = {
  id: number;
  payer: string;
  payee: string;
  /** The zero address for native QIE, otherwise the token contract. */
  token: string;
  /** In the token's smallest unit, as a string. */
  amount: string;
  /** Our dollar estimate when the payment was recorded. The amount above is the exact figure. */
  usdCents: number;
  ref: string;
  /** Seconds since 1970, from the block. */
  time: number;
  txHash: string;
  /** The contract that wrote the receipt: the checkout, or escrow when it paid out. */
  source: string;
  explorer: string;
};

export const toPublic = (r: ReceiptRow): PublicReceipt => ({
  id: r.id,
  payer: r.payer,
  payee: r.payee,
  token: r.token,
  amount: r.amount,
  usdCents: r.usd_cents,
  ref: r.ref,
  time: r.time,
  txHash: r.tx_hash,
  source: r.source,
  explorer: `${CHAIN.explorer}/tx/${r.tx_hash}`,
});
