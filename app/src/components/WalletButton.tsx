"use client";

import { useEffect, useState } from "react";
import { type Found, findWallets } from "@/lib/injected";
import { Icon } from "./Icon";

/** The browser wallet this visitor has, if any. QIE Wallet comes first. `undefined` while looking. */
export function useBrowserWallet(): Found | null | undefined {
  const [found, setFound] = useState<Found | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void findWallets().then((all) => alive && setFound(all[0] ?? null));
    return () => {
      alive = false;
    };
  }, []);
  return found;
}

/**
 * "Continue with QIE Wallet". Shown only to people whose browser has a wallet, so nobody else is offered a
 * button that cannot work.
 */
export function WalletButton({ onPress, busy, disabled, verb = "Continue", className = "btn block" }: { onPress: () => void; busy?: boolean; disabled?: boolean; verb?: string; className?: string }) {
  const found = useBrowserWallet();
  if (!found) return null;
  return (
    <button type="button" className={className} disabled={disabled || busy} onClick={onPress} data-testid="wallet-button">
      {busy ? <span className="spinner" aria-hidden="true" /> : <Icon name="lock" size={20} />} {verb} with {found.isQie ? "QIE Wallet" : found.name}
    </button>
  );
}
