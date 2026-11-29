import "server-only";
import { type Address, getAddress } from "viem";
import { factoryAbi } from "@/lib/abi";
import { publicClient } from "@/lib/chain";
import { ADDR } from "@/lib/config";
import { type PublicKey, ownerBytes } from "@/lib/userop";
import { db, now } from "./db";
import { HttpError } from "./http";

export type Credential = { credentialId: string; wallet: Address; publicKey: PublicKey; label: string; createdAt: number };

type Row = { credential_id: string; wallet: string; pub_x: string; pub_y: string; label: string; created_at: number };

const toCredential = (r: Row): Credential => ({
  credentialId: r.credential_id,
  wallet: getAddress(r.wallet),
  publicKey: { x: BigInt(r.pub_x), y: BigInt(r.pub_y) },
  label: r.label,
  createdAt: r.created_at,
});

export function credentialById(id: string): Credential | null {
  const r = db().prepare("SELECT * FROM credentials WHERE credential_id = ?").get(id) as Row | undefined;
  return r ? toCredential(r) : null;
}

export function credentialsOf(wallet: Address): Credential[] {
  const rows = db().prepare("SELECT * FROM credentials WHERE wallet = ? ORDER BY created_at").all(wallet.toLowerCase()) as Row[];
  return rows.map(toCredential);
}

/** The account address a first passkey controls. The same on every run, so money can be sent before it exists. */
export async function walletFor(publicKey: PublicKey): Promise<Address> {
  return publicClient.readContract({
    address: ADDR.factory,
    abi: factoryAbi,
    functionName: "getAddress",
    args: [[ownerBytes(publicKey)], 0n],
  });
}

/** Remembers which account a new passkey controls, so signing in later needs no typing. */
export async function registerFirstCredential(credentialId: string, publicKey: PublicKey, label: string): Promise<Credential> {
  if (credentialById(credentialId)) throw new HttpError("This passkey is already registered. Sign in instead.", 409);
  const wallet = await walletFor(publicKey);
  if (credentialsOf(wallet).length > 0) throw new HttpError("This account already exists. Sign in instead.", 409);
  db()
    .prepare("INSERT INTO credentials (credential_id, wallet, pub_x, pub_y, label, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(credentialId, wallet.toLowerCase(), publicKey.x.toString(), publicKey.y.toString(), label.slice(0, 60), now());
  return credentialById(credentialId)!;
}

/** Records an extra passkey for an account that already exists. The chain decides whether it can actually sign. */
export function addCredential(wallet: Address, credentialId: string, publicKey: PublicKey, label: string): Credential {
  if (credentialById(credentialId)) throw new HttpError("This passkey is already registered.", 409);
  db()
    .prepare("INSERT INTO credentials (credential_id, wallet, pub_x, pub_y, label, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(credentialId, wallet.toLowerCase(), publicKey.x.toString(), publicKey.y.toString(), label.slice(0, 60), now());
  return credentialById(credentialId)!;
}

export function removeCredential(wallet: Address, credentialId: string) {
  db().prepare("DELETE FROM credentials WHERE credential_id = ? AND wallet = ?").run(credentialId, wallet.toLowerCase());
}
