"use client";

import { useEffect } from "react";
import type { Address } from "viem";

const send = (owner: Address, kind: "view" | "click", block = "") => {
  const body = JSON.stringify({ owner, kind, block });
  try {
    if (!navigator.sendBeacon?.("/api/stats", new Blob([body], { type: "application/json" }))) throw new Error("no beacon");
  } catch {
    void fetch("/api/stats", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => undefined);
  }
};

/**
 * Tells the owner's statistics that the page was seen, and which block was clicked. It sends the page's owner
 * and a block id and nothing about the visitor.
 */
export function Seen({ owner, slug, blockIds }: { owner: Address; slug: string; blockIds: string[] }) {
  useEffect(() => {
    send(owner, "view");
    const ids = new Set(blockIds);
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a) return;
      const tagged = a.closest("[data-block]")?.getAttribute("data-block");
      const href = a.getAttribute("href") ?? "";
      const inPath = href.startsWith(`/${slug}/`) ? (href.match(/[?&]block=([a-z0-9]+)/)?.[1] ?? href.split("?")[0].split("/")[3]) : undefined;
      const id = tagged ?? inPath;
      if (id && ids.has(id)) send(owner, "click", id);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one view per visit to the page
  }, [owner, slug]);
  return null;
}
