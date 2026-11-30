"use client";

import { Activity } from "@/components/Activity";
import { AppShell, ScreenHeader } from "@/components/AppShell";

export default function ActivityPage() {
  return (
    <AppShell>
      {() => (
        <>
          <ScreenHeader back="/app/money" jp="りれき" title="Activity" />
          <p className="small muted">Everything that came into your account or left it, read from the QIE chain. Tap a line to see its receipt, or to check it on the explorer.</p>
          <Activity limit={30} more />
        </>
      )}
    </AppShell>
  );
}
