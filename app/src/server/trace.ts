import { decodeFunctionData, getAddress, type Address, zeroAddress } from "viem";
import { erc20Abi } from "viem";

/** One call in a node's `callTracer` result. */
export type TraceCall = {
  type: string;
  from: string;
  to?: string;
  value?: string;
  input?: string;
  error?: string;
  revertReason?: string;
  calls?: TraceCall[];
};

/** Money that moved inside a transaction: QIE when `token` is the zero address, otherwise that token. */
export type Move = { idx: number; from: Address; to: Address; token: Address; amount: bigint };

/**
 * Every value transfer in a traced transaction that really happened: native QIE carried by a call, and `transfer` or
 * `transferFrom` calls to the listed tokens. A call that failed, and everything inside it, moved nothing, so it is
 * skipped. A delegate call carries its caller's value without moving it, so its value is not counted.
 */
export function movesFromTrace(root: TraceCall, tokens: Address[]): Move[] {
  const watched = new Set(tokens.map((t) => t.toLowerCase()));
  const out: Move[] = [];
  const walk = (c: TraceCall) => {
    if (c.error || c.revertReason) return;
    const type = c.type.toUpperCase();
    const to = c.to ? getAddress(c.to) : null;
    const value = c.value ? BigInt(c.value) : 0n;
    if (to && value > 0n && type !== "DELEGATECALL" && type !== "STATICCALL") {
      out.push({ idx: out.length, from: getAddress(c.from), to, token: zeroAddress, amount: value });
    }
    if (to && type === "CALL" && watched.has(to.toLowerCase()) && c.input && c.input.length >= 10) {
      try {
        const d = decodeFunctionData({ abi: erc20Abi, data: c.input as `0x${string}` });
        if (d.functionName === "transfer") {
          const [recipient, amount] = d.args as [Address, bigint];
          if (amount > 0n) out.push({ idx: out.length, from: getAddress(c.from), to: getAddress(recipient), token: to, amount });
        } else if (d.functionName === "transferFrom") {
          const [sender, recipient, amount] = d.args as [Address, Address, bigint];
          if (amount > 0n) out.push({ idx: out.length, from: getAddress(sender), to: getAddress(recipient), token: to, amount });
        }
      } catch {
        // not a token call we read
      }
    }
    for (const k of c.calls ?? []) walk(k);
  };
  walk(root);
  return out;
}
