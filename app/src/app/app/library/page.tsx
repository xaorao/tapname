"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell, ScreenHeader } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { api } from "@/lib/account";
import { timeAgo } from "@/lib/format";

type Item = { title: string; slug: string | null; owner: string; blockId: string; receiptId: number; time: number };

function Library() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<{ items: Item[] }>("/api/library").then((r) => setItems(r.items)).catch((e: Error) => setError(e.message));
  }, []);
  return (
    <>
      <ScreenHeader back="/app/money" jp="かったもの" title="Things you bought" />
      {error && <p className="notice bad" role="alert">{error}</p>}
      <div className="stack grow" aria-busy={items === null}>
        {items?.length === 0 && <p className="notice center">Nothing yet. When you buy something, it is kept here, and your receipt opens it any time.</p>}
        {items?.map((i) => (
          <Link key={`${i.owner}-${i.blockId}`} href={i.slug ? `/${i.slug}/p/${i.blockId}` : `/r/${i.receiptId}`} className="card row" style={{ textDecoration: "none", borderRadius: 20, boxShadow: "0 4px 0 var(--ink)", minHeight: 62 }} data-testid="library-item">
            <span className="icon-tile bg-lavender"><Icon name="box" size={18} /></span>
            <span className="stack grow" style={{ gap: 0, minWidth: 0 }}>
              <span className="strong" style={{ fontSize: 14.5, overflowWrap: "anywhere" }}>{i.title}</span>
              <span className="small muted" style={{ fontSize: 12 }}>from {i.slug ?? "a seller"} · {timeAgo(i.time)}</span>
            </span>
            <Icon name="next" size={18} stroke={3} />
          </Link>
        ))}
      </div>
    </>
  );
}

export default function LibraryPage() {
  return <AppShell tabs={false}>{() => <Library />}</AppShell>;
}
