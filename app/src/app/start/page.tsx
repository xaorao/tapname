import type { Metadata } from "next";
import { Claim } from "@/components/Claim";
import { normaliseHandle } from "@/lib/handle";

export const metadata: Metadata = { title: "Claim your name" };

export default async function StartPage({ searchParams }: { searchParams: Promise<{ name?: string }> }) {
  const q = await searchParams;
  return (
    <main className="shell">
      <Claim initial={normaliseHandle(q.name ?? "").slice(0, 24)} />
    </main>
  );
}
