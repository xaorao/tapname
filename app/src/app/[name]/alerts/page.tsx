import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AlertOverlay } from "@/components/AlertOverlay";
import { lookup } from "@/server/profile";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Stream alerts", robots: { index: false } };

/** The live alert overlay for a page. It shows only what the public wall shows. */
export default async function AlertsPage({ params, searchParams }: { params: Promise<{ name: string }>; searchParams: Promise<{ voice?: string }> }) {
  const r = await lookup((await params).name);
  if ("redirect" in r) redirect(`${r.redirect}/alerts`);
  if ("notFound" in r) notFound();
  const { profile } = r;
  return <AlertOverlay owner={profile.payee} who={profile.page?.displayName || profile.slug} voice={(await searchParams).voice === "1"} />;
}
