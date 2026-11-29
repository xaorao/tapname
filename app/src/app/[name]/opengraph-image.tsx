import { ImageResponse } from "next/og";
import { PRODUCT } from "@/lib/config";
import { lookup } from "@/server/profile";

export const runtime = "nodejs";
export const alt = "A page you can pay by name";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const LOOK: Record<string, [bg: string, accent: string]> = {
  ichigo: ["#ffd3e0", "#ff9dbb"],
  matcha: ["#ddf2e4", "#a9ddb9"],
  fuji: ["#e6deff", "#c4b3ff"],
  soda: ["#d6f0f7", "#9fddee"],
};

/** The picture shown when a page's link is shared: the name, the line about them, and how to pay. */
export default async function Image({ params }: { params: Promise<{ name: string }> }) {
  const r = await lookup((await params).name);
  const profile = "profile" in r ? r.profile : null;
  const name = profile?.page?.displayName || profile?.slug || PRODUCT.name;
  const bio = profile?.page?.bio || "Pay me by name, with your face.";
  const [bg, accent] = LOOK[profile?.page?.theme ?? "ichigo"];
  const ink = "#3b2a3a";
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: bg, padding: 56, fontFamily: "sans-serif", color: ink }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1, background: "#fff6ec", border: `6px solid ${ink}`, borderRadius: 56, boxShadow: `0 16px 0 ${ink}`, padding: "52px 60px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
            <div style={{ display: "flex", width: 150, height: 150, borderRadius: 150, background: "#d9ccff", border: `6px solid ${ink}`, alignItems: "center", justifyContent: "center" }}>
              <svg width="104" height="98" viewBox="0 0 100 94">
                <path d="M24 34L20 12l20 12z" fill="#fff" stroke={ink} strokeWidth="4" strokeLinejoin="round" />
                <path d="M76 34l4-22-20 12z" fill="#fff" stroke={ink} strokeWidth="4" strokeLinejoin="round" />
                <ellipse cx="50" cy="54" rx="38" ry="32" fill="#fff" stroke={ink} strokeWidth="4" />
                <circle cx="36" cy="52" r="5" fill={ink} />
                <circle cx="64" cy="52" r="5" fill={ink} />
                <ellipse cx="26" cy="63" rx="7" ry="4.500" fill="#ff9dbb" />
                <ellipse cx="74" cy="63" rx="7" ry="4.500" fill="#ff9dbb" />
                <path d="M44 62q6 6 12 0" fill="none" stroke={ink} strokeWidth="3.500" strokeLinecap="round" />
              </svg>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
              <div style={{ fontSize: name.length > 16 ? 64 : 84, fontWeight: 900, lineHeight: 1.05 }}>{name}</div>
              <div style={{ fontSize: 34, fontWeight: 700, opacity: 0.85 }}>{bio.length > 90 ? `${bio.slice(0, 88)}…` : bio}</div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", background: accent, border: `5px solid ${ink}`, borderRadius: 32, boxShadow: `0 8px 0 ${ink}`, padding: "18px 40px", fontSize: 40, fontWeight: 900 }}>
              Smile to pay {profile?.slug ?? ""}
            </div>
            <div style={{ fontSize: 32, fontWeight: 900 }}>{PRODUCT.wordmark}</div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
