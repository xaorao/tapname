"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell, ScreenHeader } from "@/components/AppShell";
import { api } from "@/lib/account";
import { plural } from "@/lib/format";

type Group = { id: string; name: string; members: number };

/** The groups an account shares costs with, and a way to start one. */
function Groups() {
  const router = useRouter();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ groups: Group[] }>("/api/groups").then((r) => setGroups(r.groups)).catch(() => setGroups([]));
  }, []);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const { id } = await api<{ id: string }>("/api/groups", { method: "POST", body: JSON.stringify({ action: "create", name }) });
      router.push(`/app/groups/${id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <>
      <ScreenHeader back="/app/money" jp="わりかん" title="Split with friends" />
      <p className="small muted">Keep track of who paid for what on a trip or in a flat, see who owes whom in plain words, and pay back with one tap.</p>
      <div className="stack" style={{ gap: 8 }}>
        {groups?.length === 0 && <p className="notice center">No groups yet. Start one below.</p>}
        {groups?.map((g) => (
          <Link key={g.id} href={`/app/groups/${g.id}`} className="card flat row between" style={{ textDecoration: "none", borderRadius: 18, padding: "12px 14px" }} data-testid="group">
            <span className="strong" style={{ fontSize: 15.5, overflowWrap: "anywhere" }}>{g.name}</span>
            <span className="small muted">{plural(g.members, "person", "people")}</span>
          </Link>
        ))}
      </div>
      <form className="card stack push" style={{ borderRadius: 22, gap: 8 }} onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <label className="label" htmlFor="group-name">Start a group</label>
        <input id="group-name" className="input" value={name} maxLength={40} placeholder="Kyoto trip" onChange={(e) => setName(e.target.value)} />
        {error && <p role="alert" className="notice bad">{error}</p>}
        <button type="submit" className="btn primary block" disabled={busy || name.trim().length === 0}>{busy ? "One moment…" : "Start the group"}</button>
      </form>
    </>
  );
}

export default function GroupsPage() {
  return <AppShell tabs={false}>{() => <Groups />}</AppShell>;
}
