"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** "Who do you want to pay?" on the landing page. Any real `.qie` name, or a page here, opens its pay page. */
export function PayNameBox() {
  const router = useRouter();
  const [name, setName] = useState("");
  const clean = name.trim().toLowerCase().replace(/[^a-z0-9.-]/g, "");
  return (
    <form
      className="l-claim"
      onSubmit={(e) => {
        e.preventDefault();
        if (clean) router.push(`/${clean}`);
      }}
    >
      <label className="field">
        <span className="sr-only">A .qie name or a page name</span>
        <input value={name} onChange={(e) => setName(e.target.value.slice(0, 68))} placeholder="anish.qie" autoComplete="off" autoCapitalize="none" spellCheck={false} />
      </label>
      <button type="submit" className="btn mint big" style={{ minHeight: 68 }} disabled={!clean}>Open their page</button>
    </form>
  );
}
