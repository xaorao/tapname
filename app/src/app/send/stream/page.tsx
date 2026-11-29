"use client";

import { AppShell } from "@/components/AppShell";
import { StreamPay } from "@/components/StreamPay";

export default function StreamPage() {
  return <AppShell tabs={false}>{(a) => <StreamPay account={a} />}</AppShell>;
}
