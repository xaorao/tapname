import {
  type Address,
  type Hex,
  concatHex,
  decodeFunctionData,
  encodeAbiParameters,
  encodeFunctionData,
  hexToBigInt,
  keccak256,
  numberToHex,
  size,
} from "viem";
import { walletAbi, factoryAbi } from "./abi";
import { ADDR, CHAIN } from "./config";

/** An ERC-4337 v0.6 user operation. */
export type UserOp = {
  sender: Address;
  nonce: bigint;
  initCode: Hex;
  callData: Hex;
  callGasLimit: bigint;
  verificationGasLimit: bigint;
  preVerificationGas: bigint;
  maxFeePerGas: bigint;
  maxPriorityFeePerGas: bigint;
  paymasterAndData: Hex;
  signature: Hex;
};

export type Call = { target: Address; value: bigint; data: Hex };
export type PublicKey = { x: bigint; y: bigint };

const BIG_FIELDS = [
  "nonce",
  "callGasLimit",
  "verificationGasLimit",
  "preVerificationGas",
  "maxFeePerGas",
  "maxPriorityFeePerGas",
] as const;

/** A user operation as it travels in JSON: numbers as hex strings. */
export type UserOpJson = { [K in keyof UserOp]: string };

export function toJson(op: UserOp): UserOpJson {
  const out: Record<string, string> = { ...op } as never;
  for (const f of BIG_FIELDS) out[f] = numberToHex(op[f]);
  return out as UserOpJson;
}

export function fromJson(j: UserOpJson): UserOp {
  const out: Record<string, unknown> = { ...j };
  for (const f of BIG_FIELDS) out[f] = hexToBigInt(j[f] as Hex);
  return out as UserOp;
}

/** The 64-byte form in which a wallet stores a passkey owner. */
export function ownerBytes(k: PublicKey): Hex {
  return encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }], [k.x, k.y]);
}

/** Splits an uncompressed P-256 public key (x || y, optionally prefixed with 0x04) into its coordinates. */
export function parsePublicKey(hex: Hex): PublicKey {
  let h = hex.slice(2);
  if (h.length === 130 && h.startsWith("04")) h = h.slice(2);
  if (h.length !== 128) throw new Error("A P-256 public key must be 64 bytes");
  return { x: BigInt("0x" + h.slice(0, 64)), y: BigInt("0x" + h.slice(64)) };
}

/** The factory call that creates a wallet owned by these keys. Empty once the wallet exists. */
export function initCodeFor(owners: Hex[]): Hex {
  return concatHex([
    ADDR.factory,
    encodeFunctionData({ abi: factoryAbi, functionName: "createAccount", args: [owners, 0n] }),
  ]);
}

/** One call uses `execute`; several are approved together with `executeBatch`. */
export function encodeCalls(calls: Call[]): Hex {
  if (calls.length === 0) throw new Error("Nothing to do");
  if (calls.length === 1) {
    const c = calls[0];
    return encodeFunctionData({ abi: walletAbi, functionName: "execute", args: [c.target, c.value, c.data] });
  }
  return encodeFunctionData({ abi: walletAbi, functionName: "executeBatch", args: [calls] });
}

/** Reads back the calls inside a wallet's call data. Throws if it is neither `execute` nor `executeBatch`. */
export function decodeCalls(callData: Hex): Call[] {
  const d = decodeFunctionData({ abi: walletAbi, data: callData });
  if (d.functionName === "execute") {
    const [target, value, data] = d.args;
    return [{ target, value, data }];
  }
  if (d.functionName === "executeBatch") return d.args[0].map((c) => ({ ...c }));
  throw new Error("Not a wallet call");
}

/** The hash a wallet owner signs, exactly as the EntryPoint computes it. */
export function userOpHash(op: UserOp, entryPoint: Address = ADDR.entryPoint, chainId: number = CHAIN.id): Hex {
  const packed = encodeAbiParameters(
    [
      { type: "address" },
      { type: "uint256" },
      { type: "bytes32" },
      { type: "bytes32" },
      { type: "uint256" },
      { type: "uint256" },
      { type: "uint256" },
      { type: "uint256" },
      { type: "uint256" },
      { type: "bytes32" },
    ],
    [
      op.sender,
      op.nonce,
      keccak256(op.initCode),
      keccak256(op.callData),
      op.callGasLimit,
      op.verificationGasLimit,
      op.preVerificationGas,
      op.maxFeePerGas,
      op.maxPriorityFeePerGas,
      keccak256(op.paymasterAndData),
    ],
  );
  return keccak256(
    encodeAbiParameters(
      [{ type: "bytes32" }, { type: "address" }, { type: "uint256" }],
      [keccak256(packed), entryPoint, BigInt(chainId)],
    ),
  );
}

export type WebAuthnParts = {
  authenticatorData: Hex;
  clientDataJSON: string;
  challengeIndex: number;
  typeIndex: number;
  r: bigint;
  s: bigint;
};

/** Order of the P-256 curve. Wallets accept only the lower of the two valid `s` values. */
export const P256_N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;

export function lowS(s: bigint): bigint {
  return s > P256_N / 2n ? P256_N - s : s;
}

/** Wraps a passkey assertion the way the wallet expects: which owner signed, then the WebAuthn data. */
export function encodePasskeySignature(ownerIndex: bigint, w: WebAuthnParts): Hex {
  const auth = encodeAbiParameters(
    [
      {
        type: "tuple",
        components: [
          { name: "authenticatorData", type: "bytes" },
          { name: "clientDataJSON", type: "string" },
          { name: "challengeIndex", type: "uint256" },
          { name: "typeIndex", type: "uint256" },
          { name: "r", type: "uint256" },
          { name: "s", type: "uint256" },
        ],
      },
    ],
    [
      {
        authenticatorData: w.authenticatorData,
        clientDataJSON: w.clientDataJSON,
        challengeIndex: BigInt(w.challengeIndex),
        typeIndex: BigInt(w.typeIndex),
        r: w.r,
        s: lowS(w.s),
      },
    ],
  );
  return encodeAbiParameters(
    [
      {
        type: "tuple",
        components: [
          { name: "ownerIndex", type: "uint256" },
          { name: "signatureData", type: "bytes" },
        ],
      },
    ],
    [{ ownerIndex, signatureData: auth }],
  );
}

/**
 * Gas ceilings for an operation. The sponsor is charged only for gas actually used, so these are generous caps,
 * not estimates. Creating the wallet in the same operation needs more room for verification.
 */
export function gasLimits(calls: number, creating: boolean) {
  return {
    callGasLimit: 350_000n + 450_000n * BigInt(calls),
    verificationGasLimit: creating ? 900_000n : 450_000n,
    preVerificationGas: 60_000n,
  };
}

export const hasPaymaster = (op: UserOp) => size(op.paymasterAndData) >= 20;
