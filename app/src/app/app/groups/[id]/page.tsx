"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AppShell, ScreenHeader } from "@/components/AppShell";
import { CopyButton } from "@/components/CopyButton";
import { api } from "@/lib/account";
import { timeAgo } from "@/lib/format";
import { formatUsd } from "@/lib/price";
import { splitByShares } from "@/lib/split";

type Member = { wallet: string; who: string; cents: number };
type GroupView = {
  id: string;
  name: string;
  invite: string;
  me: string;
  members: Member[];
  expenses: { id: number; title: string; cents: number; payer: string; payerWho: string; mine: boolean; myShare: number; at: number }[];
  transfers: { from: string; to: string; cents: number; fromWho: string; toWho: string }[];
  paid: { from: string; to: string; cents: number; receiptId: number; at: number }[];
};

const toCents = (text: string) => {
  const v = Math.round(Number(text) * 100);
  return Number.isFinite(v) && v > 0 ? v : 0;
};

function AddCost({ group, onDone }: { group: GroupView; onDone: () => void }) {
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [payer, setPayer] = useState(group.me);
  const [among, setAmong] = useState<string[]>(group.members.map((m) => m.wallet));
  const [exact, setExact] = useState(false);
  const [byShares, setByShares] = useState(false);
  const [weights, setWeights] = useState<Record<string, string>>({});
  const [parts, setParts] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cents = toCents(amount);
  const partsTotal = among.reduce((n, w) => n + toCents(parts[w] ?? ""), 0);
  const shareOf = (w: string) => Number((weights[w] ?? "1").replace(/\D/g, "") || "0");
  const sharesOk = among.some((w) => shareOf(w) > 0);
  const shared = byShares && cents > 0 && sharesOk ? splitByShares(cents, among.map(shareOf)) : null;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/groups", {
        method: "POST",
        body: JSON.stringify({ action: "expense", id: group.id, title, cents, payer, among, ...(exact ? { amounts: Object.fromEntries(among.map((w) => [w, toCents(parts[w] ?? "")])) } : shared ? { amounts: Object.fromEntries(among.map((w, i) => [w, shared[i]])) } : {}) }),
      });
      setTitle("");
      setAmount("");
      setParts({});
      setExact(false);
      setByShares(false);
      setWeights({});
      setPayer(group.me);
      setAmong(group.members.map((m) => m.wallet));
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card stack" style={{ borderRadius: 22, gap: 8 }} aria-label="Add a cost" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <h2 className="strong" style={{ fontSize: 15 }}>Add a cost</h2>
      <div className="row" style={{ alignItems: "flex-end" }}>
        <label className="stack grow" style={{ gap: 4 }}>
          <span className="label">What for</span>
          <input className="input" value={title} maxLength={60} placeholder="Dinner" onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="stack" style={{ gap: 4, width: 110 }}>
          <span className="label">Dollars</span>
          <input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} />
        </label>
      </div>
      <label className="stack" style={{ gap: 4 }}>
        <span className="label">Paid by</span>
        <select className="input" value={payer} onChange={(e) => setPayer(e.target.value)}>
          {group.members.map((m) => <option key={m.wallet} value={m.wallet}>{m.wallet === group.me ? "Me" : m.who}</option>)}
        </select>
      </label>
      <fieldset className="stack" style={{ gap: 4, border: 0, padding: 0, margin: 0 }}>
        <legend className="label">Shared by</legend>
        {group.members.map((m) => (
          <div key={m.wallet} className="row between" style={{ minHeight: 40 }}>
            <label className="row" style={{ gap: 8 }}>
              <input type="checkbox" checked={among.includes(m.wallet)} onChange={(e) => setAmong(e.target.checked ? [...among, m.wallet] : among.filter((w) => w !== m.wallet))} style={{ width: 20, height: 20 }} />
              <span className="small strong">{m.wallet === group.me ? "Me" : m.who}</span>
            </label>
            {byShares && among.includes(m.wallet) && (
              <span className="row" style={{ gap: 6 }}>
                {shared && <span className="small muted">{formatUsd(shared[among.indexOf(m.wallet)])}</span>}
                <input className="input" style={{ width: 64, minHeight: 38 }} inputMode="numeric" aria-label={`Shares for ${m.wallet === group.me ? "me" : m.who}`} value={weights[m.wallet] ?? "1"} onChange={(e) => setWeights({ ...weights, [m.wallet]: e.target.value.replace(/\D/g, "").slice(0, 3) })} />
              </span>
            )}
            {exact && among.includes(m.wallet) && (
              <input className="input" style={{ width: 96, minHeight: 38 }} inputMode="decimal" aria-label={`Share of ${m.wallet === group.me ? "me" : m.who} in dollars`} value={parts[m.wallet] ?? ""} onChange={(e) => setParts({ ...parts, [m.wallet]: e.target.value.replace(/[^0-9.]/g, "") })} />
            )}
          </div>
        ))}
      </fieldset>
      <label className="row" style={{ gap: 8, minHeight: 40 }}>
        <input type="checkbox" checked={exact} onChange={(e) => { setExact(e.target.checked); if (e.target.checked) setByShares(false); }} style={{ width: 20, height: 20 }} />
        <span className="small strong">Not equal: type each share</span>
      </label>
      <label className="row" style={{ gap: 8, minHeight: 40 }}>
        <input type="checkbox" checked={byShares} onChange={(e) => { setByShares(e.target.checked); if (e.target.checked) setExact(false); }} style={{ width: 20, height: 20 }} />
        <span className="small strong">Not equal: split by shares, like 2 to 1</span>
      </label>
      {exact && cents > 0 && partsTotal !== cents && <p className="small" role="status">Shares add up to {formatUsd(partsTotal)} of {formatUsd(cents)}.</p>}
      {error && <p role="alert" className="notice bad">{error}</p>}
      <button type="submit" className="btn primary block" disabled={busy || !title.trim() || cents === 0 || among.length === 0 || (exact && partsTotal !== cents) || (byShares && !sharesOk)}>{busy ? "Saving…" : "Add this cost"}</button>
    </form>
  );
}

/** One group: who owes whom in plain words, paying back, the costs, and the invite link. */
function Group({ id }: { id: string }) {
  const router = useRouter();
  const [g, setG] = useState<GroupView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  const load = useCallback(() => api<{ group: GroupView }>(`/api/groups?id=${id}`).then((r) => setG(r.group)).catch((e: Error) => setError(e.message)), [id]);
  useEffect(() => {
    setOrigin(window.location.origin);
    void load();
  }, [load]);

  // While someone in the group owes money, look again every few seconds: a payment made a moment ago may not have
  // been read from the chain yet, and the person who just paid should see it land without reloading.
  const open = !!g && g.transfers.length > 0;
  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 6000);
    return () => clearInterval(t);
  }, [open, load]);

  async function post(payload: object) {
    setError(null);
    try {
      return await api<{ path?: string }>("/api/groups", { method: "POST", body: JSON.stringify({ id, ...payload }) });
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  }

  if (!g) return <>{error ? <p role="alert" className="notice bad">{error}</p> : <p className="small muted center">Loading…</p>}<Link href="/app/groups" className="btn ghost">Back to groups</Link></>;
  const name = (wallet: string, who: string) => (wallet === g.me ? "You" : who);
  const mine = g.members.find((m) => m.wallet === g.me)!;

  return (
    <>
      <ScreenHeader back="/app/groups" jp="わりかん" title={g.name} />
      <section className={`card ${mine.cents < 0 ? "bg-butter" : "bg-mint"} stack`} style={{ borderRadius: 24, gap: 8 }} aria-label="Who owes whom" data-testid="summary">
        <span className="display" style={{ fontSize: 17 }}>
          {mine.cents === 0 ? "You are all square" : mine.cents > 0 ? `You are owed ${formatUsd(mine.cents)}` : `You owe ${formatUsd(-mine.cents)}`}
        </span>
        {g.transfers.length === 0 && g.expenses.length > 0 && <span className="small">Everyone is even. Nothing to pay.</span>}
        {g.transfers.map((t) => (
          <div key={`${t.from}-${t.to}`} className="row between" data-testid="transfer">
            <span className="small strong" style={{ fontSize: 14 }}>
              {name(t.from, t.fromWho)} {t.from === g.me ? "owe" : "owes"} {t.to === g.me ? "you" : t.toWho} {formatUsd(t.cents)}
            </span>
            {t.from === g.me && (
              <button type="button" className="btn small primary" onClick={async () => { const r = await post({ action: "settle", to: t.to }); if (r?.path) router.push(r.path); }}>Pay {formatUsd(t.cents)}</button>
            )}
          </div>
        ))}
      </section>
      {error && <p role="alert" className="notice bad">{error}</p>}

      <AddCost group={g} onDone={load} />

      <section className="stack" style={{ gap: 6 }} aria-label="Costs">
        <h2 className="label">Costs</h2>
        {g.expenses.length === 0 && <p className="small muted">Nothing yet. Add the first cost above.</p>}
        {g.expenses.map((e) => (
          <div key={e.id} className="card flat row between" style={{ borderRadius: 16, padding: "8px 12px" }} data-testid="expense">
            <span className="stack" style={{ gap: 0, minWidth: 0 }}>
              <span className="small strong" style={{ overflowWrap: "anywhere" }}>{e.title}</span>
              <span className="small muted" style={{ fontSize: 12 }}>{name(e.payer, e.payerWho)} paid {formatUsd(e.cents)} · your share {formatUsd(e.myShare)} · {timeAgo(e.at)}</span>
            </span>
            {e.mine && <button type="button" className="btn small" aria-label={`Remove ${e.title}`} onClick={async () => { if (await post({ action: "remove", expenseId: e.id })) void load(); }}>Remove</button>}
          </div>
        ))}
      </section>

      {g.paid.length > 0 && (
        <section className="stack" style={{ gap: 6 }} aria-label="Paid back">
          <h2 className="label">Paid back</h2>
          {g.paid.map((p) => (
            <Link key={p.receiptId} href={`/r/${p.receiptId}`} className="card flat row between" style={{ textDecoration: "none", borderRadius: 16, padding: "8px 12px" }} data-testid="paid-back">
              <span className="small strong">{p.from} paid {p.to}</span>
              <span className="small">{formatUsd(p.cents)} · receipt {p.receiptId}</span>
            </Link>
          ))}
        </section>
      )}

      <section className="card stack" style={{ borderRadius: 22, gap: 8 }} aria-label="People">
        <h2 className="strong" style={{ fontSize: 15 }}>People</h2>
        {g.members.map((m) => (
          <div key={m.wallet} className="row between" data-testid="member">
            <span className="small strong">{name(m.wallet, m.who)}</span>
            <span className="small">{m.cents === 0 ? "even" : m.cents > 0 ? `is owed ${formatUsd(m.cents)}` : `owes ${formatUsd(-m.cents)}`}</span>
          </div>
        ))}
        <p className="small muted">Anyone with this link can join and see the group. Send it only to the people in it.</p>
        <CopyButton text={`${origin}${g.invite}`} label="Copy the invite link" />
        {g.members.length > 1 && (
          <button type="button" className="btn small" style={{ alignSelf: "flex-start" }} disabled={mine.cents !== 0} onClick={async () => { if (await post({ action: "leave" })) router.push("/app/groups"); }}>
            {mine.cents === 0 ? "Leave the group" : "Settle up before leaving"}
          </button>
        )}
      </section>
      <a href={`/api/groups?what=csv&id=${g.id}`} download className="btn ghost">Save the history as a file</a>
    </>
  );
}

export default function GroupPage() {
  const { id } = useParams<{ id: string }>();
  return <AppShell tabs={false}>{() => <Group id={id} />}</AppShell>;
}
