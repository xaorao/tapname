import "server-only";
import { type Address, isAddressEqual, zeroAddress } from "viem";
import { zoneAbi } from "@/lib/abi";
import { publicClient } from "@/lib/chain";
import { ADDR, NETWORK } from "@/lib/config";

/** The owner of `label.qie` on the chain, or null if the name does not exist. Labels are lower-case only. */
export async function qieNameOwner(label: string): Promise<Address | null> {
  if (!/^[a-z0-9-]{1,63}$/.test(label)) return null;
  const exists = await publicClient.readContract({
    address: ADDR.zone,
    abi: zoneAbi,
    functionName: "domainExistsByName",
    args: [label, "qie"],
  });
  if (!exists) return null;
  const owner = await publicClient.readContract({
    address: ADDR.zone,
    abi: zoneAbi,
    functionName: "domainOwnerByName",
    args: [label, "qie"],
  });
  return owner === zeroAddress ? null : owner;
}

const ID_API = process.env.QIE_ID_API || "https://sdk-live.qie.digital/api/v1";

/**
 * The `.qie` names an account owns, as bare labels, at most eight. QIE's public service suggests them (the chain
 * cannot list names by owner) and the chain confirms each one, so a wrong or stale suggestion is never shown.
 * The service knows mainnet only; anywhere else, and whenever it cannot be reached, the answer is an empty list.
 */
export async function ownedNames(wallet: Address, fetchImpl: typeof fetch = fetch): Promise<string[]> {
  if (NETWORK === "testnet") return [];
  let labels: string[];
  try {
    const res = await fetchImpl(`${ID_API}/domains/public/resolution/${wallet}`, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return [];
    const json = (await res.json()) as { data?: { domains?: { domainName?: unknown }[] } };
    labels = (json.data?.domains ?? [])
      .map((d) => (typeof d.domainName === "string" && d.domainName.endsWith(".qie") ? d.domainName.slice(0, -4) : ""))
      .filter((l) => /^[a-z0-9-]{1,24}$/.test(l))
      .slice(0, 8);
  } catch {
    return [];
  }
  const checked = await Promise.all(
    labels.map(async (l) => {
      const owner = await qieNameOwner(l).catch(() => null);
      return owner && isAddressEqual(owner, wallet) ? l : null;
    }),
  );
  return checked.filter((l): l is string => l !== null);
}
