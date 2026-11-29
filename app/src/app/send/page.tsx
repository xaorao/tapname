"use client";

import { AppShell } from "@/components/AppShell";
import { Send } from "@/components/Send";

export default function SendPage() {
  return <AppShell tabs={false}>{(a) => <Send account={a} />}</AppShell>;
}
