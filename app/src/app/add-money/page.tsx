import type { Metadata } from "next";
import { AddMoney } from "@/components/AddMoney";

export const metadata: Metadata = { title: "Add money" };

type Props = { searchParams: Promise<{ need?: string; back?: string }> };

export default async function AddMoneyPage({ searchParams }: Props) {
  const q = await searchParams;
  const need = q.need && /^[0-9]{1,30}$/.test(q.need) ? q.need : null;
  // Only ever send people back to a page of this site.
  const back = q.back && q.back.startsWith("/") && !q.back.startsWith("//") ? q.back : null;
  return (
    <main className="shell" style={{ ["--shell-bg" as string]: "var(--wash-sky)" }}>
      <AddMoney need={need} back={back} />
    </main>
  );
}
