"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { normaliseHandle } from "@/lib/handle";

/** The name box on the landing page. It hands the chosen name to the claim flow. */
export function ClaimBox({ cta = "Claim it" }: { cta?: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  return (
    <form className="l-claim" onSubmit={(e) => { e.preventDefault(); router.push(`/start${name ? `?name=${encodeURIComponent(name)}` : ""}`); }}>
      <label className="field">
        <span className="sr-only">Pick your name</span>
        <input value={name} onChange={(e) => setName(normaliseHandle(e.target.value).replace(/[^a-z0-9-]/g, "").slice(0, 24))} placeholder="yourname" autoComplete="off" autoCapitalize="none" spellCheck={false} />
      </label>
      <button type="submit" className="btn primary big" style={{ minHeight: 68 }}>{cta}</button>
    </form>
  );
}
