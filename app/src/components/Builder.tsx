"use client";

import { plainIssue } from "@/lib/issues";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, useAccount, type PageInfo } from "@/lib/account";
import { type Block, type BlockType, newBlockId, pageUpdate } from "@/lib/blocks";
import { formatUsd } from "@/lib/price";
import { type Ready, ScreenHeader } from "./AppShell";
import { Icon, type IconName } from "./Icon";
import { ClubEditor, PostEditor } from "./ClubEditor";
import { AskEditor, BookingEditor, CommissionEditor } from "./EscrowEditors";
import { BoardEditor } from "./Board";
import { CampaignEditor } from "./Campaign";
import { CourseEditor } from "./Course";
import { EventEditor } from "./EventEditor";
import { parseLinks } from "@/lib/importlinks";
import { StampsEditor } from "./StampCard";
import { ProductEditor } from "./ProductEditor";
import { PublicPage } from "./PublicPage";
import { refuse } from "@/lib/refuse";

const KIND: Record<BlockType, { label: string; icon: IconName; tint: string; hint: string }> = {
  tips: { label: "Treat jar", icon: "jar", tint: "bg-pink", hint: "Tips with a kind note" },
  link: { label: "Link", icon: "link", tint: "bg-lavender", hint: "Any site, shop or social" },
  text: { label: "Note", icon: "note", tint: "bg-mint", hint: "A few words on your page" },
  goal: { label: "Goal", icon: "star", tint: "bg-butter", hint: "A bar that fills as people give" },
  product: { label: "Product", icon: "box", tint: "bg-pink-soft", hint: "Sell a file, a link or a text" },
  club: { label: "Club", icon: "heart", tint: "bg-butter", hint: "Monthly members and perks" },
  post: { label: "Post", icon: "page", tint: "bg-mint", hint: "News, or for members only" },
  booking: { label: "Booking", icon: "calendar", tint: "bg-mint", hint: "Paid sessions, held safely" },
  ask: { label: "Ask me", icon: "note", tint: "bg-lavender", hint: "Paid questions, answered or refunded" },
  event: { label: "Event", icon: "star", tint: "bg-pink-soft", hint: "Tickets for meetups and lives" },
  stamps: { label: "Stamp card", icon: "heart", tint: "bg-butter", hint: "Buy some, get one free" },
  campaign: { label: "Campaign", icon: "up", tint: "bg-mint", hint: "All-or-nothing funding" },
  course: { label: "Course", icon: "page", tint: "bg-lavender", hint: "Lessons in order, bought once" },
  board: { label: "Board", icon: "person", tint: "bg-pink-soft", hint: "A place for your people to talk" },
  commission: { label: "Commission", icon: "star", tint: "bg-butter", hint: "Custom work, paid in steps" },
};

function fresh(type: BlockType): Block {
  const id = newBlockId();
  if (type === "tips") return { id, type, title: "Send me a treat", amounts: [100, 300, 500], unit: "", hidden: false };
  if (type === "goal") return { id, type, title: "New drawing tablet", body: "", target: 20_000, amounts: [300, 1000, 2500], hidden: false };
  if (type === "commission") return { id, type, title: "Commission me", body: "", stages: [{ title: "Sketch", price: 1000 }, { title: "Finished piece", price: 2000 }], days: 30, hidden: false };
  if (type === "board") return { id, type, title: "Our board", body: "", audience: "", hidden: false };
  if (type === "course") return { id, type, title: "My course", body: "", price: 1200, lessons: [{ id: newBlockId().slice(0, 8), title: "Lesson 1", free: true, afterDays: 0 }], hidden: false };
  if (type === "campaign") {
    const t = new Date(Date.now() + 30 * 86400_000);
    t.setMinutes(0, 0, 0);
    return { id, type, title: "Help me print my zine", body: "", goal: 50_000, endsAt: t.toISOString(), amounts: [500, 1500, 5000], rewards: [], hidden: false };
  }
  if (type === "stamps") return { id, type, title: "Stamp card", per: 300, need: 5, reward: "One free treat", hidden: false };
  if (type === "event") {
    const t = new Date(Date.now() + 7 * 86400_000);
    t.setMinutes(0, 0, 0);
    return { id, type, title: "My event", body: "", startsAt: t.toISOString(), place: "", city: "", price: 0, capacity: 0, hidden: false };
  }
  if (type === "booking") return { id, type, title: "Book a session with me", body: "", price: 1800, minutes: 30, slots: [], cancelHours: 24, packSessions: 0, packPrice: 0, hidden: false };
  if (type === "ask") return { id, type, title: "Ask me anything", body: "", price: 500, days: 7, hidden: false };
  if (type === "club") return { id, type, title: "Join my club", body: "", tiers: [{ id: newBlockId().slice(0, 8), name: "Friend", price: 300, perks: "Members-only posts", limit: 0 }], trialDays: 0, hidden: false };
  if (type === "post") return { id, type, title: "A new post", preview: "", audience: "", hidden: false };
  if (type === "product") return { id, type, title: "My sticker pack", body: "", price: 400, gives: "file", flexible: false, detail: "", limit: 0, endsAt: "", bump: "", hidden: false };
  if (type === "link") return { id, type, title: "My link", url: "", hidden: false };
  return { id, type, title: "Hello", body: "", hidden: false };
}

const summary = (b: Block) =>
  b.type === "commission" ? `Commission · ${b.stages.length} steps · ${formatUsd(b.stages.reduce((n, x) => n + x.price, 0)).replace(".00", "")}` : b.type === "board" ? `Board · ${b.audience ? (b.audience.startsWith("level:") ? "supporters" : "members") : "everyone"}` : b.type === "course" ? `Course · ${formatUsd(b.price).replace(".00", "")} · ${b.lessons.length} lesson${b.lessons.length === 1 ? "" : "s"}` : b.type === "campaign" ? `Campaign · ${formatUsd(b.goal).replace(".00", "")} goal` : b.type === "stamps" ? `Stamp card · ${b.need} stamps` : b.type === "event" ? `Event · ${b.price === 0 ? "free" : formatUsd(b.price).replace(".00", "")}` : b.type === "booking" ? `Booking · ${formatUsd(b.price).replace(".00", "")} · ${b.slots.length} times` : b.type === "ask" ? `Paid question · ${formatUsd(b.price).replace(".00", "")}` : b.type === "club" ? `Club · ${b.tiers.map((t) => formatUsd(t.price).replace(".00", "")).join(", ")} a month` : b.type === "post" ? (b.audience ? "Post · members only" : "Post · everyone") : b.type === "product" ? `Product · ${formatUsd(b.price).replace(".00", "")}` : b.type === "goal" ? `Goal · ${formatUsd(b.target).replace(".00", "")}` : b.type === "tips" ? `Treat jar · ${b.amounts.map((a) => formatUsd(a).replace(".00", "")).join(", ")}` : b.type === "link" ? b.url.replace(/^https?:\/\//, "") || "Link" : "Note";

type Draft = { displayName: string; bio: string; theme: PageInfo["theme"]; blocks: Block[]; showEarnings: boolean; receiveQusdc: boolean };

/** The page editor. Every change is saved on its own and the real page updates at once. */
export function Builder({ account, welcome }: { account: Ready; welcome: boolean }) {
  const { setPage } = useAccount();
  const page = account.page;
  const [draft, setDraft] = useState<Draft>({ displayName: page.displayName, bio: page.bio, theme: page.theme, blocks: page.blocks, showEarnings: page.showEarnings, receiveQusdc: page.receiveQusdc });
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [preview, setPreview] = useState(false);
  const [status, setStatus] = useState<{ kind: "saved" | "saving" | "problem"; text: string }>({ kind: "saved", text: "Saved" });
  const first = useRef(true);
  // The newest change that has not reached the server yet. It is never dropped: leaving the screen sends it at once.
  const pending = useRef<ReturnType<typeof pageUpdate.parse> | null>(null);

  const flush = useRef(async (keepalive = false) => {
    const body = pending.current;
    if (!body) return;
    pending.current = null;
    try {
      const { page: saved } = await api<{ page: PageInfo }>("/api/pages", { method: "PUT", body: JSON.stringify(body), keepalive });
      setPage(saved);
      setStatus({ kind: "saved", text: "Saved" });
    } catch (e) {
      pending.current ??= body;
      setStatus({ kind: "problem", text: (e as Error).message });
    }
  });

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const parsed = pageUpdate.safeParse(draft);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      pending.current = null;
      const named = draft.blocks.map((b) => ({ title: b.title?.trim() || KIND[b.type].label }));
      setStatus({ kind: "problem", text: `Not saved yet. ${issue ? plainIssue(issue, named) : "Something needs fixing."}` });
      return;
    }
    pending.current = parsed.data;
    setStatus({ kind: "saving", text: "Saving…" });
    const t = setTimeout(() => void flush.current(), 500);
    return () => clearTimeout(t);
  }, [draft]);

  useEffect(() => {
    const send = flush.current;
    const onHide = () => void send(true);
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      void send(true);
    };
  }, []);

  const patch = (id: string, change: Partial<Block>) =>
    setDraft((d) => ({ ...d, blocks: d.blocks.map((b) => (b.id === id ? ({ ...b, ...change } as Block) : b)) }));
  const move = (i: number, by: number) =>
    setDraft((d) => {
      const j = i + by;
      if (j < 0 || j >= d.blocks.length) return d;
      const next = [...d.blocks];
      [next[i], next[j]] = [next[j], next[i]];
      return { ...d, blocks: next };
    });
  const remove = (id: string) => setDraft((d) => ({ ...d, blocks: d.blocks.filter((b) => b.id !== id) }));
  const [pasted, setPasted] = useState("");
  const [pasteNote, setPasteNote] = useState<string | null>(null);
  const bringLinks = () => {
    const room = 40 - draft.blocks.length;
    const { links, skipped } = parseLinks(pasted, Math.max(0, Math.min(20, room)));
    if (links.length === 0) return setPasteNote(room <= 0 ? "Your page is full. Remove a block first." : "No links found. Each line needs a web address.");
    setDraft((d) => ({ ...d, blocks: [...d.blocks, ...links.map((l) => ({ id: newBlockId(), type: "link" as const, title: l.title, url: l.url, hidden: false }))] }));
    setPasted("");
    setPasteNote(null);
    setAdding(false);
    setStatus({ kind: "saving", text: `Added ${links.length} ${links.length === 1 ? "link" : "links"}${skipped.length ? `, skipped ${skipped.length}` : ""}. Saving…` });
  };
  const add = (type: BlockType) => {
    const b = fresh(type);
    setDraft((d) => ({ ...d, blocks: [...d.blocks, b] }));
    setAdding(false);
    setOpen(b.id);
  };

  if (preview) {
    return (
      <>
        <div className="row between">
          <button type="button" className="btn small" onClick={() => setPreview(false)}><Icon name="back" size={16} stroke={3} /> Keep editing</button>
          <span className="pill bg-butter">preview</span>
        </div>
        <div style={{ border: "var(--line)", borderRadius: 28, overflow: "hidden", boxShadow: "var(--drop)" }}>
          <PublicPage slug={page.handle} qieName={null} payee={account.wallet} displayName={draft.displayName} bio={draft.bio} theme={draft.theme} blocks={draft.blocks} received={0} supporters={0} wall={[]} raised={{}} earnedCents={null} preview />
        </div>
      </>
    );
  }

  if (adding) {
    return (
      <>
        <ScreenHeader jp="ブロックを えらぶ" title="What will you add?" right={<button type="button" className="round-btn" aria-label="Close" onClick={() => setAdding(false)}><Icon name="close" size={18} stroke={3.200} /></button>} />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
          {(Object.keys(KIND) as BlockType[]).map((t) => (
            <button key={t} type="button" onClick={() => add(t)} className={`card ${KIND[t].tint} stack`} style={{ minHeight: 108, gap: 4, textAlign: "left", alignItems: "flex-start" }}>
              <Icon name={KIND[t].icon} size={26} stroke={2.400} />
              <span className="display" style={{ fontSize: 15.5 }}>{KIND[t].label}</span>
              <span className="small">{KIND[t].hint}</span>
            </button>
          ))}
        </div>
        <p className="small muted center">Every block takes money with the same one approval.</p>
        <section className="card stack" style={{ borderRadius: 22, gap: 8 }} aria-label="Bring your links">
          <h2 className="strong" style={{ fontSize: 15 }}>Moving from another link page?</h2>
          <p className="small muted">Paste your links, one per line, with a title before each if you like. Each becomes a link block.</p>
          <textarea className="textarea mono" rows={4} aria-label="Links to bring over" value={pasted} onChange={(e) => { setPasted(e.target.value); setPasteNote(null); }} placeholder={"My shop https://example.com/shop\ninstagram.com/mochi"} autoCapitalize="none" spellCheck={false} />
          <button type="button" className="btn small primary" style={{ alignSelf: "flex-start" }} disabled={pasted.trim().length === 0} onClick={bringLinks}>Add these links</button>
          {pasteNote && <p role="status" className="small">{pasteNote}</p>}
        </section>
      </>
    );
  }

  return (
    <>
      <ScreenHeader
        jp="わたしの ページ"
        title={page.handle}
        right={
          <div className="row" style={{ gap: 8 }}>
            <Link href="/app/look" className="btn small bg-lavender">Look</Link>
            <Link href="/app/share" className="btn small bg-butter">Share</Link>
          </div>
        }
      />
      {welcome && (
        <p className="notice good" role="status">Your page is live. Add what you make, then share your link.</p>
      )}

      <section className="card bg-pink-soft stack" style={{ borderRadius: 24, gap: 10 }} aria-label="About you">
        <label className="stack" style={{ gap: 4 }}>
          <span className="label">Your name</span>
          <input className="input" value={draft.displayName} maxLength={40} onChange={(e) => setDraft((d) => ({ ...d, displayName: e.target.value }))} />
        </label>
        <label className="stack" style={{ gap: 4 }}>
          <span className="label">A line about you</span>
          <textarea className="textarea" rows={2} value={draft.bio} maxLength={160} onChange={(e) => setDraft((d) => ({ ...d, bio: e.target.value }))} placeholder="Tiny cats and big feelings." />
        </label>
        <label className="row" style={{ gap: 8, minHeight: 44 }}>
          <input type="checkbox" checked={draft.showEarnings} onChange={(e) => setDraft((d) => ({ ...d, showEarnings: e.target.checked }))} style={{ width: 20, height: 20 }} />
          <span className="small" style={{ fontSize: 13 }}>Show how much I have received on my page</span>
        </label>
        <label className="row" style={{ gap: 8, minHeight: 44 }}>
          <input type="checkbox" checked={draft.receiveQusdc} onChange={(e) => setDraft((d) => ({ ...d, receiveQusdc: e.target.checked }))} style={{ width: 20, height: 20 }} data-testid="receive-qusdc" />
          <span className="small" style={{ fontSize: 13 }}>Get paid in dollars (QUSDC), so a payment keeps its value. Up to $20 a payment; above that, in QIE.</span>
        </label>
        <div className="row between">
          <span className="small" role="status" aria-live="polite" data-testid="save-status" style={{ color: "#6b4a63" }}>{status.text}</span>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn small" onClick={() => setPreview(true)}><Icon name="eye" size={16} /> Preview</button>
            <Link href={`/${page.handle}`} className="btn small">Open page</Link>
          </div>
        </div>
      </section>

      <div className="row between">
        <h2 className="strong" style={{ fontSize: 14 }}>Your blocks</h2>
        <span className="small muted">Use the arrows to move</span>
      </div>

      <div className="stack">
        {draft.blocks.length === 0 && <p className="notice center">Nothing here yet. Add your first block below.</p>}
        {draft.blocks.map((b, i) => {
          const k = KIND[b.type];
          const isOpen = open === b.id;
          return (
            <div key={b.id} className="card" style={{ padding: 0, borderRadius: 20, boxShadow: b.hidden ? "none" : "0 4px 0 var(--ink)", borderStyle: b.hidden ? "dashed" : undefined }} data-testid="block" data-hidden={b.hidden ? "true" : undefined}>
              <div className="row" style={{ padding: "8px 10px 8px 6px", gap: 6 }}>
                <div className="stack" style={{ gap: 0 }}>
                  <button type="button" className="btn ghost" style={{ minHeight: 34, minWidth: 40, padding: "0 6px", textDecoration: "none" }} aria-label={`Move ${b.title} up`} disabled={i === 0} onClick={() => move(i, -1)}><Icon name="up" size={16} stroke={3} /></button>
                  <button type="button" className="btn ghost" style={{ minHeight: 34, minWidth: 40, padding: "0 6px", textDecoration: "none" }} aria-label={`Move ${b.title} down`} disabled={i === draft.blocks.length - 1} onClick={() => move(i, 1)}><Icon name="down" size={16} stroke={3} /></button>
                </div>
                <button type="button" className="row grow" style={{ background: "transparent", border: 0, padding: 0, textAlign: "left", minWidth: 0, minHeight: 48 }} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : b.id)}>
                  <span className={`icon-tile ${k.tint}`}><Icon name={k.icon} size={18} /></span>
                  <span className="stack" style={{ gap: 0, minWidth: 0 }}>
                    <span className="strong" style={{ fontSize: 14.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b.title || k.label}</span>
                    <span className="small muted" style={{ fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b.hidden ? "Hidden · " : ""}{summary(b)}</span>
                  </span>
                </button>
                <button type="button" role="switch" aria-checked={!b.hidden} aria-label={`Show ${b.title}`} onClick={() => patch(b.id, { hidden: !b.hidden })} style={{ width: 54, height: 44, background: "transparent", border: 0, padding: 0, display: "flex", alignItems: "center", flexShrink: 0 }}>
                  <span style={{ width: 54, height: 30, borderRadius: 999, background: b.hidden ? "color-mix(in srgb, var(--text) 14%, var(--surface))" : "var(--mint)", border: "var(--line)", display: "flex", alignItems: "center", padding: "0 2px", justifyContent: b.hidden ? "flex-start" : "flex-end" }}>
                    <span style={{ width: 20, height: 20, borderRadius: "50%", background: "#fff", border: "var(--line)" }} />
                  </span>
                </button>
              </div>
              {isOpen && (
                <div className="stack" style={{ padding: "4px 14px 14px", gap: 10, borderTop: "2.5px dashed color-mix(in srgb, var(--text) 25%, transparent)" }}>
                  <label className="stack" style={{ gap: 4, marginTop: 8 }}>
                    <span className="label">Title</span>
                    <input className="input" value={b.title} maxLength={60} onChange={(e) => patch(b.id, { title: e.target.value })} />
                  </label>
                  {b.type === "tips" && (
                    <label className="stack" style={{ gap: 4 }}>
                      <span className="label">Your word for one (optional)</span>
                      <input className="input" value={b.unit} maxLength={16} onChange={(e) => patch(b.id, { unit: e.target.value })} placeholder="coffee, treat, pizza" />
                      <span className="small muted">With a word, the buttons read &ldquo;1 coffee&rdquo;, &ldquo;3 coffees&rdquo;, priced from the first amount.</span>
                    </label>
                  )}
                  {b.type === "goal" && (
                    <>
                      <label className="stack" style={{ gap: 4 }}>
                        <span className="label">What it is for</span>
                        <textarea className="textarea" rows={2} value={b.body} maxLength={200} onChange={(e) => patch(b.id, { body: e.target.value })} />
                      </label>
                      <label className="stack" style={{ gap: 4 }}>
                        <span className="label">Goal in dollars</span>
                        <input className="input" inputMode="decimal" defaultValue={b.target / 100} aria-label="Goal in dollars"
                          onBlur={(e) => {
                            const v = Math.round(Number(e.target.value) * 100);
                            if (Number.isFinite(v) && v >= 100 && v <= 10_000_000) patch(b.id, { target: v });
                            else refuse(e.target, String(b.target / 100), "A goal is from $1 to $100,000.");
                          }} />
                      </label>
                    </>
                  )}
                  {(b.type === "tips" || b.type === "goal") && (
                    <fieldset className="stack" style={{ gap: 6, border: 0, padding: 0, margin: 0 }}>
                      <legend className="label" style={{ padding: 0, marginBottom: 4 }}>Amounts people can tap (in dollars)</legend>
                      <div className="row wrap">
                        {b.amounts.map((a, n) => (
                          <input key={n} className="input" style={{ width: 76, textAlign: "center" }} inputMode="decimal" aria-label={`Amount ${n + 1}`} defaultValue={a / 100}
                            onBlur={(e) => {
                              const v = Math.round(Number(e.target.value) * 100);
                              if (Number.isFinite(v) && v >= 50 && v <= 50_000) patch(b.id, { amounts: b.amounts.map((x, m) => (m === n ? v : x)) });
                              else refuse(e.target, String(a / 100), "Type an amount from $0.50 to $500.");
                            }} />
                        ))}
                        {b.amounts.length < 4 && <button type="button" className="btn small" onClick={() => patch(b.id, { amounts: [...b.amounts, 1000] })}>Add</button>}
                        {b.amounts.length > 1 && <button type="button" className="btn small" onClick={() => patch(b.id, { amounts: b.amounts.slice(0, -1) })}>Remove last</button>}
                      </div>
                    </fieldset>
                  )}
                  {b.type === "commission" && <CommissionEditor block={b} onChange={(c) => patch(b.id, c)} />}
                  {b.type === "board" && <BoardEditor block={b} clubs={draft.blocks.filter((x) => x.type === "club")} onChange={(c) => patch(b.id, c)} />}
                  {b.type === "course" && <CourseEditor owner={account.wallet} block={b} onChange={(c) => patch(b.id, c)} beforeSave={() => flush.current()} />}
                  {b.type === "campaign" && <CampaignEditor owner={account.wallet} signer={account} block={b} onChange={(c) => patch(b.id, c)} beforeSave={() => flush.current()} />}
                  {b.type === "stamps" && <StampsEditor block={b} onChange={(c) => patch(b.id, c)} />}
                  {b.type === "event" && <EventEditor block={b} onChange={(c) => patch(b.id, c)} />}
                  {b.type === "booking" && <BookingEditor block={b} onChange={(c) => patch(b.id, c)} />}
                  {b.type === "ask" && <AskEditor block={b} onChange={(c) => patch(b.id, c)} />}
                  {b.type === "club" && <ClubEditor block={b} onChange={(c) => patch(b.id, c)} />}
                  {b.type === "post" && <PostEditor owner={account.wallet} block={b} blocks={draft.blocks} onChange={(c) => patch(b.id, c)} beforeSave={() => flush.current()} />}
                  {b.type === "product" && (
                    <ProductEditor owner={account.wallet} signer={account} block={b} others={draft.blocks.filter((x) => x.type === "product" && x.id !== b.id && !x.flexible).map((x) => ({ id: x.id, title: x.title }))} onChange={(c) => patch(b.id, c)} beforeSave={() => flush.current()} />
                  )}
                  {b.type === "link" && (
                    <label className="stack" style={{ gap: 4 }}>
                      <span className="label">Web address</span>
                      <input className="input" type="url" inputMode="url" value={b.url} maxLength={300} onChange={(e) => patch(b.id, { url: e.target.value })} placeholder="https://" />
                    </label>
                  )}
                  {b.type === "text" && (
                    <label className="stack" style={{ gap: 4 }}>
                      <span className="label">Words</span>
                      <textarea className="textarea" rows={3} value={b.body} maxLength={600} onChange={(e) => patch(b.id, { body: e.target.value })} />
                    </label>
                  )}
                  <button type="button" className="btn small" style={{ alignSelf: "flex-start" }} onClick={() => remove(b.id)}><Icon name="trash" size={16} /> Delete this block</button>
                </div>
              )}
            </div>
          );
        })}
        <button type="button" className="btn mint dashed block" style={{ minHeight: 60 }} onClick={() => setAdding(true)}>
          <Icon name="plus" stroke={3.400} /> Add a block
        </button>
      </div>
    </>
  );
}
