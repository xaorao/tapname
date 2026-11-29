import { ImageResponse } from "next/og";
import { PRODUCT } from "@/lib/config";
import { formatUsd } from "@/lib/price";
import { lookup } from "@/server/profile";
import { recapOf } from "@/server/recap";

export const runtime = "nodejs";
export const alt = "A year of giving and receiving";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The picture shown when a year recap is shared: the name, the year and the two totals. */
export default async function Image({ params }: { params: Promise<{ name: string }> }) {
  const r = await lookup((await params).name);
  const profile = "profile" in r ? r.profile : null;
  const year = new Date().getUTCFullYear();
  const x = profile ? await recapOf(profile.payee, year) : null;
  const name = profile?.page?.displayName || profile?.slug || PRODUCT.name;
  const ink = "#3b2a3a";
  const box = { display: "flex", flexDirection: "column" as const, flex: 1, border: `5px solid ${ink}`, borderRadius: 40, boxShadow: `0 10px 0 ${ink}`, padding: "28px 36px", gap: 6 };
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#ffd3e0", padding: 56, fontFamily: "sans-serif", color: ink }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1, background: "#fff6ec", border: `6px solid ${ink}`, borderRadius: 56, boxShadow: `0 16px 0 ${ink}`, padding: "48px 56px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontSize: name.length > 16 ? 60 : 78, fontWeight: 900 }}>{`${name}'s ${year}`}</div>
            <div style={{ fontSize: 30, fontWeight: 900 }}>{PRODUCT.wordmark}</div>
          </div>
          <div style={{ display: "flex", gap: 28 }}>
            <div style={{ ...box, background: "#ffe8a3" }}>
              <div style={{ fontSize: 30, fontWeight: 800 }}>Gave</div>
              <div style={{ fontSize: 76, fontWeight: 900 }}>{formatUsd(x?.gave.cents ?? 0)}</div>
              <div style={{ fontSize: 28, fontWeight: 700 }}>{`to ${x?.gave.people ?? 0} ${x?.gave.people === 1 ? "person" : "people"}`}</div>
            </div>
            <div style={{ ...box, background: "#bfead2" }}>
              <div style={{ fontSize: 30, fontWeight: 800 }}>Received</div>
              <div style={{ fontSize: 76, fontWeight: 900 }}>{formatUsd(x?.got.cents ?? 0)}</div>
              <div style={{ fontSize: 28, fontWeight: 700 }}>{`from ${x?.got.people ?? 0} ${x?.got.people === 1 ? "person" : "people"}`}</div>
            </div>
          </div>
          <div style={{ fontSize: 28, fontWeight: 700, marginTop: 20 }}>Counted from receipts on the QIE chain.</div>
        </div>
      </div>
    ),
    size,
  );
}
