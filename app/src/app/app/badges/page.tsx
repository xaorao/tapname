"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell, ScreenHeader } from "@/components/AppShell";
import { type Badge, BadgeList } from "@/components/BadgeList";
import { api, type Account } from "@/lib/account";

/** Every badge the signed-in account has earned by supporting people, with a public page to show them. */
function Badges({ account }: { account: Account }) {
  const [badges, setBadges] = useState<Badge[] | null>(null);
  useEffect(() => {
    api<{ badges: Badge[] }>("/api/support").then((r) => setBadges(r.badges)).catch(() => setBadges([]));
  }, []);
  const slug = account.page?.handle;
  return (
    <>
      <ScreenHeader back="/app/money" jp="バッジ" title="Your badges" />
      <p className="small muted">You earn a badge by supporting someone. It grows as you give more. Payments you made without your name are left out.</p>
      {badges ? <BadgeList badges={badges} empty="No badges yet. Support someone with $1 or more to earn your first." /> : <p className="small muted center">Loading…</p>}
      {slug && badges && badges.length > 0 && <Link href={`/${slug}/supports`} className="btn butter block push">See the public page of your badges</Link>}
      {slug && <Link href={`/${slug}/recap`} className="btn ghost">See your year so far</Link>}
    </>
  );
}

export default function BadgesPage() {
  return <AppShell tabs={false}>{(account) => <Badges account={account} />}</AppShell>;
}
