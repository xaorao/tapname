"use client";

import { useState } from "react";

/** Copies text. With `absolute`, a path such as "/mochi" is copied as the full address of this site. */
export function CopyButton({ text, label = "Copy", className = "btn small butter", absolute = false }: { text: string; label?: string; className?: string; absolute?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={done ? "btn small mint" : className}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(absolute ? `${window.location.origin}${text}` : text);
          setDone(true);
          setTimeout(() => setDone(false), 1800);
        } catch {
          setDone(false);
        }
      }}
    >
      {done ? "Copied!" : label}
    </button>
  );
}
