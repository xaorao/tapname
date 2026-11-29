import type { Metadata } from "next";
import Link from "next/link";
import { JoinGroup } from "@/components/JoinGroup";
import { Mochi } from "@/components/Mochi";
import { plural } from "@/lib/format";
import { invitePreview } from "@/server/groups";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Join a group", robots: { index: false }, referrer: "no-referrer" };

/** An invite link to a group. It shows the group's name and joins the visitor, making an account first if needed. */
export default async function InvitePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ k?: string }> }) {
  const { id } = await params;
  const secret = ((await searchParams).k ?? "").slice(0, 40);
  const preview = /^[a-z0-9]{10}$/.test(id) ? invitePreview(id, secret) : null;
  return (
    <main className="shell">
      <div className="screen" style={{ alignItems: "center", justifyContent: "center", textAlign: "center" }}>
        <Mochi mood={preview ? "joy" : "sleepy"} size={110} />
        {preview ? (
          <>
            <span className="jp" lang="ja">わりかん</span>
            <h1 className="display" style={{ fontSize: 26, overflowWrap: "anywhere" }}>Join &ldquo;{preview.name}&rdquo;</h1>
            <p style={{ fontWeight: 700 }}>{plural(preview.members, "person", "people")} sharing costs. You will see who paid for what and what you owe.</p>
            <JoinGroup id={id} secret={secret} />
          </>
        ) : (
          <>
            <h1 className="display" style={{ fontSize: 24 }}>This invite link does not work</h1>
            <p style={{ fontWeight: 700 }}>Ask the person who sent it for a fresh one.</p>
            <Link href="/" className="btn ghost">Go home</Link>
          </>
        )}
      </div>
    </main>
  );
}
