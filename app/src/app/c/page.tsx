import type { Metadata } from "next";
import { Collect } from "@/components/Collect";

export const metadata: Metadata = { title: "Money for you", robots: { index: false } };

export default function CollectPage() {
  return (
    <main className="shell" style={{ ["--shell-bg" as string]: "var(--butter-soft)" }}>
      <Collect />
    </main>
  );
}
