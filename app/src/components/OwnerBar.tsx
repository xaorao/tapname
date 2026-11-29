"use client";

import Link from "next/link";
import { type Address, isAddressEqual } from "viem";
import { useAccount } from "@/lib/account";

/** Shown at the top of a page only to the person who owns it. */
export function OwnerBar({ wallet }: { wallet: Address }) {
  const { account } = useAccount();
  if (!account || !isAddressEqual(account.wallet, wallet)) return <span />;
  return (
    <Link href="/app" className="btn small" style={{ textDecoration: "none" }}>
      Edit my page
    </Link>
  );
}
