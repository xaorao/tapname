import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CourseOutline } from "@/components/Course";
import { Icon } from "@/components/Icon";
import { plural } from "@/lib/format";
import { formatUsd } from "@/lib/price";
import { lookup } from "@/server/profile";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ name: string; block: string }> };

async function load(p: Props["params"]) {
  const { name, block } = await p;
  const r = await lookup(name);
  if ("redirect" in r) redirect(`${r.redirect}/course/${block}`);
  if ("notFound" in r) notFound();
  const b = r.profile.page?.blocks.find((x) => x.id === block && x.type === "course" && !x.hidden);
  if (!b || b.type !== "course") notFound();
  return { profile: r.profile, b };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { b } = await load(params);
  return { title: b.title, description: b.body || undefined };
}

/** A course: what it teaches, its lessons, and which of them are open to whoever is looking. */
export default async function CoursePage({ params }: Props) {
  const { profile, b } = await load(params);
  const who = profile.page?.displayName || profile.slug;
  return (
    <main className="shell" data-theme={profile.page?.theme ?? "ichigo"} style={{ ["--shell-bg" as string]: "var(--page-bg)" }}>
      <div className="screen" style={{ ["--screen-bg" as string]: "var(--page-bg)" }}>
        <div className="row between">
          <Link href={`/${profile.slug}`} className="round-btn" aria-label={`Back to ${who}'s page`}><Icon name="back" stroke={3} /></Link>
          <Link href={`/${profile.slug}`} className="pill" style={{ textDecoration: "none", padding: "4px 14px" }}>{who}</Link>
        </div>
        <div className="stack" style={{ gap: 4 }}>
          <span className="jp" lang="ja">こうざ</span>
          <h1 className="display" style={{ fontSize: 26, overflowWrap: "anywhere" }}>{b.title}</h1>
          {b.body && <p style={{ fontSize: 14.5, fontWeight: 700, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{b.body}</p>}
          <div className="row wrap" style={{ gap: 8 }}>
            <span className="pill bg-butter">{formatUsd(b.price).replace(".00", "")}</span>
            <span className="pill">{plural(b.lessons.length, "lesson")}</span>
          </div>
        </div>
        <CourseOutline owner={profile.payee} slug={profile.slug} block={b} />
      </div>
    </main>
  );
}
