"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import { api, useAccount } from "@/lib/account";
import { type CourseBlock, newBlockId } from "@/lib/blocks";
import { type LessonState, waitText } from "@/lib/courses";
import { plural } from "@/lib/format";
import { formatUsd } from "@/lib/price";
import { Icon } from "./Icon";
import { refuse } from "@/lib/refuse";

type Lesson = CourseBlock["lessons"][number];
type OutlineLesson = { id: string; title: string; free: boolean; afterDays: number; state: LessonState; done: boolean; ready: boolean };
type Outline = { bought: boolean; owner: boolean; receiptId: number | null; students: number; done: number; lessons: OutlineLesson[] };

/** One lesson in the owner's editor: its title, when it opens, and its words, saved apart from the page. */
function LessonEditor({ owner, blockId, lesson, index, onChange, onRemove, beforeSave }: { owner: Address; blockId: string; lesson: Lesson; index: number; onChange: (c: Partial<Lesson>) => void; onRemove: () => void; beforeSave: () => Promise<void> }) {
  const [body, setBody] = useState("");
  const touched = useRef(false);
  const [state, setState] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const n = index + 1;

  useEffect(() => {
    beforeSave()
      .then(() => api<{ body: string | null }>(`/api/courses?owner=${owner}&block=${blockId}&lesson=${lesson.id}`))
      .then((r) => {
        if (!touched.current) setBody(r.body ?? "");
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per lesson
  }, [owner, blockId, lesson.id]);

  async function save() {
    setBusy(true);
    setState(null);
    try {
      await beforeSave();
      await api("/api/courses", { method: "POST", body: JSON.stringify({ blockId, lessonId: lesson.id, body }) });
      setState({ ok: true, text: `Lesson ${n} saved.` });
    } catch (e) {
      setState({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <fieldset className="stack" style={{ gap: 6, border: "var(--line-thin)", borderRadius: 16, padding: "8px 10px 10px", margin: 0 }}>
      <legend className="label" style={{ padding: "0 4px" }}>Lesson {n}</legend>
      <input className="input" aria-label={`Lesson ${n} title`} value={lesson.title} maxLength={60} onChange={(e) => onChange({ title: e.target.value })} />
      <div className="row wrap" style={{ gap: "4px 14px" }}>
        <label className="row" style={{ gap: 6, minHeight: 36 }}>
          <input type="checkbox" checked={lesson.free} onChange={(e) => onChange({ free: e.target.checked })} style={{ width: 18, height: 18 }} aria-label={`Lesson ${n} is a free preview`} />
          <span className="small strong">Free preview</span>
        </label>
        {!lesson.free && (
          <label className="row" style={{ gap: 6 }}>
            <span className="small strong">Opens after</span>
            <input className="input" style={{ width: 64, minHeight: 36 }} inputMode="numeric" aria-label={`Lesson ${n} opens after days`} value={lesson.afterDays || ""} placeholder="0" onChange={(e) => onChange({ afterDays: Math.min(365, Number(e.target.value.replace(/\D/g, "")) || 0) })} />
            <span className="small strong">days</span>
          </label>
        )}
      </div>
      <textarea className="textarea" rows={4} aria-label={`Lesson ${n} words`} value={body} maxLength={40_000} onChange={(e) => { touched.current = true; setBody(e.target.value); }} placeholder="The lesson itself" />
      <div className="row wrap">
        <button type="button" className="btn small primary" disabled={busy} onClick={save}>{busy ? "Saving…" : `Save lesson ${n}`}</button>
        <button type="button" className="btn small" onClick={onRemove} aria-label={`Remove lesson ${n}`}>Remove</button>
      </div>
      {state && <p className={`notice ${state.ok ? "good" : "bad"}`} role={state.ok ? "status" : "alert"}>{state.text}</p>}
    </fieldset>
  );
}

export function CourseEditor({ owner, block, onChange, beforeSave }: { owner: Address; block: CourseBlock; onChange: (c: Partial<CourseBlock>) => void; beforeSave: () => Promise<void> }) {
  const setLesson = (i: number, c: Partial<Lesson>) => onChange({ lessons: block.lessons.map((l, k) => (k === i ? { ...l, ...c } : l)) });
  return (
    <>
      <label className="stack" style={{ gap: 4 }}>
        <span className="label">What people will learn</span>
        <textarea className="textarea" rows={2} value={block.body} maxLength={400} onChange={(e) => onChange({ body: e.target.value })} />
      </label>
      <label className="stack" style={{ gap: 4, width: 130 }}>
        <span className="label">Price ($)</span>
        <input className="input" inputMode="decimal" aria-label="Course price in dollars" defaultValue={block.price / 100}
          onBlur={(e) => {
            const v = Math.round(Number(e.target.value) * 100);
            if (Number.isFinite(v) && v >= 50 && v <= 50_000) onChange({ price: v });
            else refuse(e.target, String(block.price / 100), "Type an amount from $0.50 to $500.");
          }} />
      </label>
      {block.lessons.map((l, i) => (
        <LessonEditor key={l.id} owner={owner} blockId={block.id} lesson={l} index={i} onChange={(c) => setLesson(i, c)} onRemove={() => onChange({ lessons: block.lessons.filter((_, k) => k !== i) })} beforeSave={beforeSave} />
      ))}
      {block.lessons.length < 60 && (
        <button type="button" className="btn small dashed" style={{ alignSelf: "flex-start" }} onClick={() => onChange({ lessons: [...block.lessons, { id: newBlockId().slice(0, 8), title: `Lesson ${block.lessons.length + 1}`, free: false, afterDays: 0 }] })}>
          <Icon name="plus" size={16} /> Add a lesson
        </button>
      )}
      <p className="small muted">Make one lesson a free preview so people can try before they buy. Buyers keep the course for good.</p>
    </>
  );
}

function useOutline(owner: Address, blockId: string) {
  const { account } = useAccount();
  const [o, setO] = useState<Outline | null>(null);
  const load = useCallback(() => api<{ outline: Outline | null }>(`/api/courses?owner=${owner}&block=${blockId}`).then((r) => setO(r.outline)).catch(() => undefined), [owner, blockId]);
  useEffect(() => {
    if (account !== undefined) void load();
  }, [account, load]);
  return { o, load, account };
}

/** The course page: the list of lessons with what is open to this reader, their progress, and the way to buy. */
export function CourseOutline({ owner, slug, block }: { owner: Address; slug: string; block: CourseBlock }) {
  const { o } = useOutline(owner, block.id);
  if (!o) return <p className="small muted center">Loading…</p>;
  const total = o.lessons.length;
  const now = Date.now() / 1000;
  return (
    <>
      {(o.bought || o.owner) && (
        <section className="card bg-mint stack" style={{ borderRadius: 22, gap: 6 }} aria-label="Your progress" data-testid="progress">
          <span className="display" style={{ fontSize: 16 }}>{o.owner ? `Your course · ${plural(o.students, "student")}` : `${o.done} of ${total} done`}</span>
          {!o.owner && (
            <div role="progressbar" aria-valuenow={o.done} aria-valuemin={0} aria-valuemax={total} aria-label="Lessons done" style={{ height: 16, borderRadius: 999, background: "#fff", border: "var(--line)", overflow: "hidden" }}>
              <div style={{ width: `${total ? (o.done / total) * 100 : 0}%`, height: "100%", background: "var(--pink)" }} />
            </div>
          )}
          {o.receiptId && <Link href={`/r/${o.receiptId}`} className="small strong">See your receipt</Link>}
        </section>
      )}
      <ol className="stack" style={{ gap: 8, listStyle: "none", padding: 0, margin: 0 }} aria-label="Lessons">
        {o.lessons.map((l, i) => {
          const inner = (
            <>
              <span className={`icon-tile ${l.done ? "bg-mint" : l.state.open ? "bg-butter" : ""}`} aria-hidden="true">{l.done ? <Icon name="check" size={18} stroke={3} /> : l.state.open ? i + 1 : <Icon name="lock" size={16} stroke={3} />}</span>
              <span className="stack grow" style={{ gap: 0, minWidth: 0 }}>
                <span className="strong" style={{ fontSize: 15, overflowWrap: "anywhere" }}>{l.title}</span>
                <span className="small muted" style={{ fontSize: 12 }}>
                  {l.done ? "done" : l.state.why === "preview" ? "free preview" : l.state.why === "not-yet" ? `opens ${waitText(l.state.opensAt!, now)}` : l.state.why === "not-bought" ? (l.afterDays ? `for buyers, ${plural(l.afterDays, "day")} in` : "for buyers") : l.state.why === "owner" ? (l.ready ? (l.free ? "free preview" : l.afterDays ? `opens after ${plural(l.afterDays, "day")}` : "opens at once") : "no words yet") : "open"}
                </span>
              </span>
            </>
          );
          const style = { textDecoration: "none", borderRadius: 18, padding: "8px 12px", minHeight: 56 } as const;
          return (
            <li key={l.id} data-testid="lesson" data-open={l.state.open}>
              {l.state.open ? <Link href={`/${slug}/course/${block.id}/${l.id}`} className="card flat row" style={style}>{inner}</Link> : <div className="card flat row" style={{ ...style, borderStyle: "dashed" }}>{inner}</div>}
            </li>
          );
        })}
        {total === 0 && <p className="small muted">No lessons yet.</p>}
      </ol>
      {!o.bought && !o.owner && (
        <div className="stack push" style={{ gap: 6 }}>
          <Link href={`/${slug}/course/${block.id}/buy`} className="btn primary big block">Buy the course for {formatUsd(block.price).replace(".00", "")}</Link>
          <p className="small muted center">One payment. Yours for good. {o.students > 0 ? `${plural(o.students, "person has", "people have")} bought it.` : ""}</p>
        </div>
      )}
    </>
  );
}

/** One lesson: its words if open to this reader, a tick box, and the way to the next one. */
export function LessonView({ owner, slug, block, lessonId }: { owner: Address; slug: string; block: CourseBlock; lessonId: string }) {
  const { o, load, account } = useOutline(owner, block.id);
  const [body, setBody] = useState<string | null | undefined>(undefined);
  const [ticked, setTicked] = useState<boolean | null>(null);
  useEffect(() => {
    if (account === undefined) return;
    api<{ body: string | null }>(`/api/courses?owner=${owner}&block=${block.id}&lesson=${lessonId}`).then((r) => setBody(r.body)).catch(() => setBody(null));
  }, [account, owner, block.id, lessonId]);
  const i = block.lessons.findIndex((l) => l.id === lessonId);
  const me = o?.lessons[i];
  const next = o?.lessons[i + 1];
  const home = `/${slug}/course/${block.id}`;

  if (body === undefined || !o) return <p className="small muted center">Loading…</p>;
  if (body === null) {
    return (
      <section className="card bg-lavender stack" style={{ borderRadius: 24, gap: 8 }} data-testid="lesson-locked">
        <span className="display" style={{ fontSize: 17 }}>{me?.state.why === "not-yet" ? `This lesson opens ${waitText(me.state.opensAt!, Date.now() / 1000)}` : "This lesson is for buyers"}</span>
        {me?.state.why === "not-yet" ? <Link href={home} className="btn block">Back to the course</Link> : <Link href={`${home}/buy`} className="btn primary block">Buy the course for {formatUsd(block.price).replace(".00", "")}</Link>}
      </section>
    );
  }
  return (
    <>
      <div style={{ fontSize: 16, fontWeight: 500, lineHeight: 1.65, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }} data-testid="lesson-body">{body || "The teacher has not written this lesson yet."}</div>
      <div className="stack push" style={{ gap: 8 }}>
        {account && !o.owner && (o.bought || me?.free) && (
          <label className="card flat row" style={{ borderRadius: 18, gap: 10, minHeight: 52 }}>
            <input
              type="checkbox"
              checked={ticked ?? !!me?.done}
              style={{ width: 22, height: 22 }}
              onChange={async (e) => {
                const done = e.target.checked;
                setTicked(done); // shown at once; put back if the server refuses
                try {
                  await api("/api/courses", { method: "POST", body: JSON.stringify({ owner, blockId: block.id, lessonId, done }) });
                } catch {
                  setTicked(!done);
                }
                void load();
              }}
            />
            <span className="strong">I finished this lesson</span>
          </label>
        )}
        {next && (next.state.open ? <Link href={`${home}/${next.id}`} className="btn primary block">Next: {next.title}</Link> : <p className="small muted center">Next: {next.title} ({next.state.why === "not-yet" ? `opens ${waitText(next.state.opensAt!, Date.now() / 1000)}` : "for buyers"})</p>)}
        <Link href={home} className="btn ghost">All lessons</Link>
      </div>
    </>
  );
}
