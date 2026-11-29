export type Receipt = {
  id: number;
  payer: string;
  payee: string;
  /** The zero address for native QIE, otherwise the token contract. */
  token: string;
  /** In the token's smallest unit. */
  amount: string;
  /** A dollar estimate made when the payment was recorded. `amount` is the exact figure. */
  usdCents: number;
  ref: string;
  /** Seconds since 1970, from the block. */
  time: number;
  txHash: string;
  source: string;
  explorer: string;
};

export type Payment = { payee: string; order: string; ref: string; paid: boolean; paidUsdCents: number; receipts: Receipt[] };
export type NameInfo = { name: string; payee: string; qieName: string | null; hasPage: boolean; displayName: string; paymentsReceived: number };
export type WebhookEvent = { type: "payment.received"; id: string; created: number; receipt: Receipt } | { type: "ping"; created: number; message: string };

export class TapnameError extends Error {
  status: number;
  constructor(message: string, status: number);
}

export class Tapname {
  origin: string;
  constructor(host: string, options?: { fetch?: typeof fetch });
  checkoutUrl(p: { name: string; cents: number; order: string; back?: string; label?: string }): string;
  name(name: string): Promise<NameInfo>;
  receipt(id: number | string): Promise<Receipt>;
  payment(p: { payee: string; order: string }): Promise<Payment>;
  isPaid(p: { payee: string; order: string; cents: number; tolerance?: number }): Promise<boolean>;
}

export function verifyWebhook(p: { body: string; header: string | null | undefined; secret: string; maxAgeSeconds?: number; now?: number }): Promise<WebhookEvent>;
