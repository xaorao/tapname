import "server-only";
import { getPrice } from "@/lib/price";

/** The current price in the form the pay screen takes, or null if it cannot be read. */
export async function priceProp(): Promise<{ usdE8: string; source: "feed" | "pool"; feedAge: number } | null> {
  try {
    const p = await getPrice();
    return { usdE8: p.usdE8.toString(), source: p.source, feedAge: p.feedAge };
  } catch {
    return null;
  }
}
