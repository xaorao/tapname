/** The words for "approve this", which differ by how a person signs: with their face, or in their wallet. */
export function approveWords(a?: { kind?: "passkey" | "wallet" } | null) {
  return a?.kind === "wallet"
    ? { act: "Confirm to", waiting: "Confirm it in your wallet…", look: "Confirm it in your wallet", wallet: true as const }
    : { act: "Smile to", waiting: "Waiting for your face or fingerprint…", look: "Look at your phone to approve", wallet: false as const };
}
