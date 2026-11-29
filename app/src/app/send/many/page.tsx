"use client";

import { AppShell } from "@/components/AppShell";
import { SendMany } from "@/components/SendMany";

export default function SendManyPage() {
  return <AppShell tabs={false}>{(a) => <SendMany account={a} />}</AppShell>;
}
