import { type Hex, keccak256, toHex } from "viem";

/** The fingerprint of a note that goes on the chain with its payment. The salt stops the text being guessed from it. */
export function noteHash(salt: string, body: string): Hex {
  return keccak256(toHex(`${salt}\n${body.trim()}`));
}

export function newSalt(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}
