"use client";

import { useEffect, useState } from "react";
import { AppShell, type Ready, ScreenHeader } from "@/components/AppShell";
import { CopyButton } from "@/components/CopyButton";
import { api } from "@/lib/account";

/** Ways to bring people to the page from elsewhere: a button for a website, live alerts for a stream, and Discover. */
function Widgets({ account }: { account: Ready }) {
  const handle = account.page.handle;
  const [origin, setOrigin] = useState("");
  const [floating, setFloating] = useState(false);
  const [label, setLabel] = useState("Send me a treat");
  const [listed, setListed] = useState(account.page.listed);
  const [saved, setSaved] = useState<string | null>(null);
  const [thanks, setThanks] = useState(account.page.autoThanks);
  const [thanksSaved, setThanksSaved] = useState<string | null>(null);
  useEffect(() => setOrigin(window.location.origin), []);

  const clean = label.replace(/["<>&]/g, "").slice(0, 40) || "Send me a treat";
  const snippet = `<script async src="${origin}/widget.js" data-name="${handle}"${floating ? ' data-mode="floating"' : ""} data-label="${clean}"></script>`;
  const alerts = `${origin}/${handle}/alerts`;

  async function setDiscover(on: boolean) {
    setListed(on);
    setSaved(null);
    try {
      await api("/api/pages", { method: "PUT", body: JSON.stringify({ listed: on }) });
      setSaved(on ? "Your page is in Discover." : "Your page is out of Discover.");
    } catch (e) {
      setListed(!on);
      setSaved((e as Error).message);
    }
  }

  return (
    <>
      <ScreenHeader back="/app/share" jp="ひろめよう" title="Buttons and alerts" />

      <section className="card stack" style={{ borderRadius: 22, gap: 10 }} aria-label="Button for your website">
        <h2 className="strong" style={{ fontSize: 15 }}>A button for your website</h2>
        <p className="small muted">Paste this where the button should appear. It opens your pay page in a new tab.</p>
        <label className="stack" style={{ gap: 4 }}>
          <span className="label">Words on the button</span>
          <input className="input" value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} />
        </label>
        <label className="row" style={{ gap: 8, minHeight: 40 }}>
          <input type="checkbox" checked={floating} onChange={(e) => setFloating(e.target.checked)} style={{ width: 20, height: 20 }} />
          <span className="small strong">Float in the corner of every page</span>
        </label>
        <span aria-hidden="true" style={{ alignSelf: "flex-start", display: "inline-flex", alignItems: "center", minHeight: 48, padding: "0 22px", borderRadius: 999, background: "#FF9EBB", color: "#3B2A3A", border: "3px solid #3B2A3A", boxShadow: "0 5px 0 #3B2A3A", fontWeight: 800 }}>{clean}</span>
        <code className="mono" style={{ fontSize: 12, overflowWrap: "anywhere", background: "#fff", color: "#3B2A3A", border: "var(--line-thin)", borderRadius: 12, padding: 10 }} data-testid="snippet">{snippet}</code>
        <CopyButton text={snippet} label="Copy the code" />
      </section>

      <section className="card stack" style={{ borderRadius: 22, gap: 10 }} aria-label="Stream alerts">
        <h2 className="strong" style={{ fontSize: 15 }}>Live alerts for your stream</h2>
        <p className="small muted">Add this address as a browser source in your streaming software. Each new payment pops up for six seconds. Private notes never appear. Add <strong>?voice=1</strong> to have it read aloud.</p>
        <code className="mono" style={{ fontSize: 12, overflowWrap: "anywhere", background: "#fff", color: "#3B2A3A", border: "var(--line-thin)", borderRadius: 12, padding: 10 }} data-testid="alerts-url">{alerts}</code>
        <CopyButton text={alerts} label="Copy the address" />
      </section>

      <section className="card stack" style={{ borderRadius: 22, gap: 8 }} aria-label="Automatic thank-you">
        <h2 className="strong" style={{ fontSize: 15 }}>Thank everyone automatically</h2>
        <p className="small muted">These words appear as your reply on the wall under every new payment. You can still write your own reply to any of them.</p>
        <textarea className="textarea" rows={2} aria-label="Automatic thank-you words" value={thanks} maxLength={200} placeholder="Thank you so much! It means a lot." onChange={(e) => setThanks(e.target.value)} />
        <button type="button" className="btn small primary" style={{ alignSelf: "flex-start" }} onClick={async () => {
          setThanksSaved(null);
          try {
            await api("/api/pages", { method: "PUT", body: JSON.stringify({ autoThanks: thanks }) });
            setThanksSaved(thanks.trim() ? "Saved. New payments will be thanked." : "Saved. No automatic reply.");
          } catch (e) {
            setThanksSaved((e as Error).message);
          }
        }}>Save</button>
        {thanksSaved && <p role="status" className="small">{thanksSaved}</p>}
      </section>

      <section className="card stack" style={{ borderRadius: 22, gap: 8 }} aria-label="Discover">
        <label className="row" style={{ gap: 8, minHeight: 40 }}>
          <input type="checkbox" checked={listed} onChange={(e) => void setDiscover(e.target.checked)} style={{ width: 20, height: 20 }} />
          <span className="small strong">Show my page in Discover</span>
        </label>
        {saved && <p role="status" className="small">{saved}</p>}
      </section>
    </>
  );
}

export default function WidgetsPage() {
  return <AppShell tabs={false} needsPage>{(a) => <Widgets account={a} />}</AppShell>;
}
