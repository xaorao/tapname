"use client";

import { useEffect, useState } from "react";
import { AppShell, ScreenHeader } from "@/components/AppShell";
import { api } from "@/lib/account";
import { plural } from "@/lib/format";
import { daysLeft } from "@/lib/membership";

type Member = { who: string; tierName: string; until: number };

function Members() {
  const [members, setMembers] = useState<Member[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<{ members: Member[] }>("/api/members").then((r) => setMembers(r.members)).catch((e: Error) => setError(e.message));
  }, []);
  const now = Math.floor(Date.now() / 1000);
  return (
    <>
      <ScreenHeader back="/app/money" jp="メンバー" title="Your members" />
      {error && <p className="notice bad" role="alert">{error}</p>}
      {members && <span className="pill bg-mint" style={{ alignSelf: "flex-start" }}>{plural(members.length, "member")} right now</span>}
      <div className="stack grow" aria-busy={members === null}>
        {members?.length === 0 && <p className="notice center">No members yet. Share your page and the first to join will show up here.</p>}
        {members?.map((m) => (
          <div key={m.who} className="card flat row between" style={{ borderRadius: 18 }} data-testid="member">
            <span className="strong" style={{ fontSize: 14.5 }}>{m.who}</span>
            <span className="small">{m.tierName} · {plural(daysLeft(m.until, now), "day")} left</span>
          </div>
        ))}
      </div>
    </>
  );
}

export default function MembersPage() {
  return <AppShell tabs={false} needsPage>{() => <Members />}</AppShell>;
}
