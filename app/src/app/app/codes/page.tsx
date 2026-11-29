"use client";

import { useEffect, useState } from "react";
import { AppShell, type Ready, ScreenHeader } from "@/components/AppShell";
import { api } from "@/lib/account";

type Code = { code: string; percent: number; blockId: string; maxUses: number; endsAt: number; used: number };

function Codes({ account }: { account: Ready }) {
  const products = account.page.blocks.filter((b) => b.type === "product");
  const [codes, setCodes] = useState<Code[] | null>(null);
  const [code, setCode] = useState("");
  const [percent, setPercent] = useState("20");
  const [blockId, setBlockId] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [days, setDays] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ codes: Code[] }>("/api/codes").then((r) => setCodes(r.codes)).catch((e: Error) => setError(e.message));
  }, []);

  async function add() {
    setError(null);
    try {
      const r = await api<{ codes: Code[] }>("/api/codes", {
        method: "POST",
        body: JSON.stringify({ code, percent: Number(percent), blockId, maxUses: Number(maxUses || 0), days: Number(days || 0) }),
      });
      setCodes(r.codes);
      setCode("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const remove = (c: string) => api<{ codes: Code[] }>(`/api/codes?code=${encodeURIComponent(c)}`, { method: "DELETE" }).then((r) => setCodes(r.codes)).catch((e: Error) => setError(e.message));
  const title = (id: string) => products.find((p) => p.id === id)?.title ?? "every product";

  return (
    <>
      <ScreenHeader back="/app" jp="わりびき" title="Discount codes" />
      <form className="card stack" style={{ borderRadius: 22, gap: 8 }} onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <div className="row">
          <label className="stack grow" style={{ gap: 4 }}>
            <span className="label">Code</span>
            <input className="input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))} maxLength={24} placeholder="FRIENDS20" />
          </label>
          <label className="stack" style={{ gap: 4, width: 96 }}>
            <span className="label">Percent off</span>
            <input className="input" inputMode="numeric" value={percent} onChange={(e) => setPercent(e.target.value.replace(/\D/g, ""))} />
          </label>
        </div>
        <label className="stack" style={{ gap: 4 }}>
          <span className="label">Works on</span>
          <select className="input" value={blockId} onChange={(e) => setBlockId(e.target.value)}>
            <option value="">Every product</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </label>
        <div className="row">
          <label className="stack grow" style={{ gap: 4 }}>
            <span className="label">Uses allowed (blank: no limit)</span>
            <input className="input" inputMode="numeric" value={maxUses} onChange={(e) => setMaxUses(e.target.value.replace(/\D/g, ""))} />
          </label>
          <label className="stack grow" style={{ gap: 4 }}>
            <span className="label">Days it lasts (blank: forever)</span>
            <input className="input" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} />
          </label>
        </div>
        {error && <p role="alert" className="notice bad">{error}</p>}
        <button type="submit" className="btn primary block" disabled={code.length < 3}>Save code</button>
      </form>
      <div className="stack grow" aria-busy={codes === null}>
        {codes?.length === 0 && <p className="notice center">No codes yet.</p>}
        {codes?.map((c) => (
          <div key={c.code} className="card flat row between" style={{ borderRadius: 18 }} data-testid="code">
            <div className="stack" style={{ gap: 0 }}>
              <span className="strong mono" style={{ fontSize: 14 }}>{c.code} · {c.percent}% off</span>
              <span className="small muted" style={{ fontSize: 12 }}>
                {title(c.blockId)} · used {c.used}{c.maxUses ? ` of ${c.maxUses}` : ""}{c.endsAt ? ` · ends ${new Date(c.endsAt * 1000).toLocaleDateString()}` : ""}
              </span>
            </div>
            <button type="button" className="btn small" onClick={() => remove(c.code)}>Delete</button>
          </div>
        ))}
      </div>
    </>
  );
}

export default function CodesPage() {
  return <AppShell tabs={false} needsPage>{(a) => <Codes account={a} />}</AppShell>;
}
