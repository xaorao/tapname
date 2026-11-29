"use client";

import Link from "next/link";
import { useState } from "react";
import { AppShell, type Ready, ScreenHeader } from "@/components/AppShell";
import { Mochi } from "@/components/Mochi";
import { api, useAccount, type PageInfo } from "@/lib/account";
import { type Theme, THEMES } from "@/lib/blocks";

const LOOKS: Record<Theme, { name: string; jp: string }> = {
  ichigo: { name: "Strawberry", jp: "いちご" },
  matcha: { name: "Matcha", jp: "まっちゃ" },
  fuji: { name: "Wisteria", jp: "ふじ" },
  soda: { name: "Soda float", jp: "ソーダ" },
};

function Look({ account }: { account: Ready }) {
  const { setPage } = useAccount();
  const page = account.page;
  const [theme, setTheme] = useState<Theme>(page.theme);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "problem">("idle");

  async function wear() {
    setState("saving");
    try {
      const { page: saved } = await api<{ page: PageInfo }>("/api/pages", {
        method: "PUT",
        body: JSON.stringify({ theme }),
      });
      setPage(saved);
      setState("saved");
    } catch {
      setState("problem");
    }
  }

  const tips = page.blocks.find((b) => b.type === "tips" && !b.hidden);
  const others = page.blocks.filter((b) => b.type !== "tips" && !b.hidden).slice(0, 2);
  return (
    <>
      <ScreenHeader back="/app" jp="きせかえ" title="Dress up your page" />
      <div data-theme={theme} className="stack pastel" style={{ minHeight: 300, borderRadius: 28, background: "var(--page-bg)", border: "var(--line)", boxShadow: "0 6px 0 var(--ink)", alignItems: "center", gap: 9, padding: "18px 26px" }} aria-label="Preview of your page">
        <div style={{ width: 70, height: 70, borderRadius: "50%", background: "var(--accent-soft)", border: "var(--line)", boxShadow: "0 4px 0 var(--ink)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Mochi size={50} />
        </div>
        <span className="display" style={{ fontSize: 19, color: "var(--text)" }}>{page.displayName || page.handle}</span>
        <div className="btn accent block" style={{ minHeight: 46, fontSize: 14.5, boxShadow: "var(--drop-sm)", borderRadius: 16 }}>{tips?.title ?? "Send me a treat"}</div>
        {others.map((b) => (
          <div key={b.id} className="btn block" style={{ minHeight: 42, fontSize: 13.5, fontFamily: "var(--font-body)", fontWeight: 900, boxShadow: "var(--drop-sm)", borderRadius: 16 }}>{b.title}</div>
        ))}
      </div>
      <h2 className="strong" style={{ fontSize: 14 }}>Flavours</h2>
      <div role="radiogroup" aria-label="Flavour" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
        {THEMES.map((t) => {
          const on = t === theme;
          return (
            <button key={t} type="button" role="radio" aria-checked={on} data-theme={t} onClick={() => { setTheme(t); setState("idle"); }} className="row pastel" style={{ height: 84, borderRadius: 22, background: "var(--page-bg)", border: on ? "3.5px solid var(--ink)" : "var(--line)", boxShadow: on ? "0 1px 0 var(--ink)" : "var(--drop)", gap: 9, padding: "0 12px", textAlign: "left", color: "var(--text)" }}>
              <span style={{ display: "flex", flexShrink: 0 }}>
                <span style={{ width: 26, height: 26, borderRadius: "50%", background: "var(--accent)", border: "var(--line-thin)" }} />
                <span style={{ width: 26, height: 26, borderRadius: "50%", background: "var(--accent-soft)", border: "var(--line-thin)", marginLeft: -10 }} />
              </span>
              <span className="stack" style={{ gap: 0 }}>
                <span className="display" style={{ fontSize: 13.5, whiteSpace: "nowrap" }}>{LOOKS[t].name}</span>
                <span lang="ja" style={{ fontSize: 12, fontWeight: 900 }}>{LOOKS[t].jp}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p className="notice">No logo of ours is forced onto your page. It is your page.</p>
      <div className="stack push">
        <p className="small center" role="status" aria-live="polite">{state === "saved" ? "Your page is wearing it now." : state === "problem" ? "That could not be saved. Try again." : ""}</p>
        <button type="button" className="btn primary big block" onClick={wear} disabled={state === "saving" || (theme === page.theme && state !== "problem")}>
          {state === "saving" ? "Saving…" : theme === page.theme ? "Wearing this look" : "Wear this look"}
        </button>
        <Link href={`/${page.handle}`} className="btn ghost">See my page</Link>
      </div>
    </>
  );
}

export default function LookPage() {
  return <AppShell tabs={false} needsPage>{(a) => <Look account={a} />}</AppShell>;
}
