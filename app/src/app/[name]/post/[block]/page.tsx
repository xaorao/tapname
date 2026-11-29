import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Icon } from "@/components/Icon";
import { PostBody } from "@/components/PostBody";
import { lookup } from "@/server/profile";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Post" };

/** A post. The preview is public; the rest is fetched only for someone allowed to read it. */
export default async function PostPage({ params }: { params: Promise<{ name: string; block: string }> }) {
  const { name, block } = await params;
  const r = await lookup(name);
  if ("redirect" in r) redirect(`${r.redirect}/post/${block}`);
  if ("notFound" in r) notFound();
  const { profile } = r;
  const post = profile.page?.blocks.find((b) => b.id === block && b.type === "post" && !b.hidden);
  if (!post || post.type !== "post") notFound();
  const who = profile.page?.displayName || profile.slug;

  return (
    <main className="shell" data-theme={profile.page?.theme ?? "ichigo"} style={{ ["--shell-bg" as string]: "var(--page-bg)" }}>
      <div className="screen">
        <div className="row between">
          <Link href={`/${profile.slug}`} className="round-btn" aria-label={`Back to ${who}'s page`}><Icon name="back" stroke={3} /></Link>
          <Link href={`/${profile.slug}`} className="pill" style={{ textDecoration: "none", padding: "4px 14px" }}>{who}</Link>
        </div>
        <h1 className="display" style={{ fontSize: 26, overflowWrap: "anywhere" }}>{post.title}</h1>
        {post.preview && <p style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.55, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{post.preview}</p>}
        <PostBody owner={profile.payee} slug={profile.slug} blockId={post.id} gated={!!post.audience} />
      </div>
    </main>
  );
}
