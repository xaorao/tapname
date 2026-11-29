"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { Builder } from "@/components/Builder";

function Inner() {
  const welcome = useSearchParams().get("welcome") === "1";
  return <AppShell needsPage>{(a) => <Builder account={a} welcome={welcome} />}</AppShell>;
}

export default function AppHome() {
  return (
    <Suspense>
      <Inner />
    </Suspense>
  );
}
