"use client";

import Link from "next/link";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { AppShell, type Ready, ScreenHeader } from "@/components/AppShell";
import { CopyButton } from "@/components/CopyButton";
import { Mochi } from "@/components/Mochi";

function Share({ account }: { account: Ready }) {
  const handle = account.page.handle;
  const [url, setUrl] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  const [canShare, setCanShare] = useState(false);
  const caption = `I made a tiny page. You can send me a treat with just your face: ${url}`;

  useEffect(() => {
    const u = `${window.location.origin}/${handle}`;
    setUrl(u);
    setCanShare(typeof navigator.share === "function");
    QRCode.toString(u, { type: "svg", margin: 1, errorCorrectionLevel: "H", color: { dark: "#3B2A3A", light: "#FFFFFF" } }).then(setQr).catch(() => setQr(null));
  }, [handle]);

  function saveSticker() {
    if (!qr) return;
    const blob = new Blob([qr], { type: "image/svg+xml" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${handle}-qr.svg`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <>
      <ScreenHeader back="/app" jp="みんなに おしえよう" title="Your page is live!" />
      <div style={{ alignSelf: "center", width: 286, background: "#fff6ec", border: "3px solid var(--ink)", borderRadius: 30, boxShadow: "0 8px 0 var(--ink)", padding: "18px 18px 14px", display: "flex", flexDirection: "column", alignItems: "center", gap: 10, transform: "rotate(-2deg)", color: "var(--on-pastel)" }}>
        <div style={{ position: "relative", width: 214, height: 214, borderRadius: 18, overflow: "hidden", background: "#fff" }}>
          {qr ? <div role="img" aria-label={`QR code that opens ${url}`} dangerouslySetInnerHTML={{ __html: qr }} /> : <div aria-busy="true" style={{ width: 214, height: 214 }} />}
          <div style={{ position: "absolute", left: 77, top: 77, width: 60, height: 60, borderRadius: "50%", background: "#ffd3e0", border: "3px solid #3b2a3a", display: "flex", alignItems: "center", justifyContent: "center" }} aria-hidden="true">
            <Mochi size={40} />
          </div>
        </div>
        <span className="display" style={{ fontSize: 22, overflowWrap: "anywhere", textAlign: "center" }}>{handle}</span>
        <span className="strong" style={{ fontSize: 13 }}>Scan, smile, pay</span>
      </div>

      <div className="field" style={{ paddingRight: 6, marginTop: 6 }}>
        <span className="strong grow" style={{ fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} data-testid="page-url">{url.replace(/^https?:\/\//, "")}</span>
        <CopyButton text={url} className="btn small primary" />
      </div>

      <div className="notice stack" style={{ gap: 8, color: "var(--text)" }}>
        <p><strong>Ready-made caption:</strong> &ldquo;{caption}&rdquo;</p>
        <div className="row wrap">
          <CopyButton text={caption} label="Copy caption" />
          {canShare && (
            <button type="button" className="btn small mint" onClick={() => navigator.share({ text: caption, url }).catch(() => undefined)}>Share…</button>
          )}
        </div>
      </div>

      <Link href="/app/widgets" className="btn bg-cream block">More ways to be found</Link>

      <div className="row push" style={{ gap: 10 }}>
        <button type="button" className="btn grow" onClick={saveSticker} disabled={!qr}>Save QR</button>
        <Link href={`/${handle}`} className="btn primary grow">See my page</Link>
      </div>
    </>
  );
}

export default function SharePage() {
  return <AppShell tabs={false} bg="var(--butter)" needsPage>{(a) => <div className="stack bg-butter" style={{ gap: 14, flexGrow: 1 }}><Share account={a} /></div>}</AppShell>;
}
