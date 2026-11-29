"use client";

/** The last line of defence: shown if even the page frame fails. Plain, with no dependencies that could fail too. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", background: "#fff6ec", color: "#3b2a3a", fontFamily: "system-ui, sans-serif", padding: 24 }}>
        <main style={{ maxWidth: 420, textAlign: "center", display: "flex", flexDirection: "column", gap: 14 }}>
          <h1 style={{ fontSize: 24, margin: 0 }}>We could not load the app just now</h1>
          <p style={{ margin: 0, fontWeight: 600, lineHeight: 1.5 }}>This is on our side. Nothing was sent and your money has not moved.</p>
          <button type="button" onClick={reset} style={{ minHeight: 52, borderRadius: 26, border: "3px solid #3b2a3a", background: "#ff9ebb", color: "#3b2a3a", fontSize: 17, fontWeight: 800, cursor: "pointer" }}>Try again</button>
        </main>
      </body>
    </html>
  );
}
