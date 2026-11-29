import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LessonView } from "@/components/Course";
import { Icon } from "@/components/Icon";
import { lookup } from "@/server/profile";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Lesson", robots: { index: false } };

type Props = { params: Promise<{ name: string; block: string; lesson: string }> };

/** One lesson. Its words are never in this page's source: they are fetched only for a reader the lesson is open to. */
export default async function LessonPage({ params }: Props) {
  const { name, block, lesson } = await params;
  const r = await lookup(name);
  if ("redirect" in r) redirect(`${r.redirect}/course/${block}/${lesson}`);
  if ("notFound" in r) notFound();
  const { profile } = r;
  const b = profile.page?.blocks.find((x) => x.id === block && x.type === "course" && !x.hidden);
  if (!b || b.type !== "course") notFound();
  const i = b.lessons.findIndex((l) => l.id === lesson);
  if (i < 0) notFound();
  return (
    <main className="shell" data-theme={profile.page?.theme ?? "ichigo"}>
      <div className="screen">
        <div className="row">
          <Link href={`/${profile.slug}/course/${b.id}`} className="round-btn" aria-label="All lessons"><Icon name="back" stroke={3} /></Link>
          <div className="stack" style={{ gap: 0, minWidth: 0 }}>
            <span className="small muted">{b.title} · lesson {i + 1} of {b.lessons.length}</span>
            <h1 className="display" style={{ fontSize: 22, overflowWrap: "anywhere" }}>{b.lessons[i].title}</h1>
          </div>
        </div>
        <LessonView owner={profile.payee} slug={profile.slug} block={b} lessonId={lesson} />
      </div>
    </main>
  );
}
