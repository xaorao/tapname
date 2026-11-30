import { PRODUCT } from "@/lib/config";
import { shareCard } from "@/lib/sharecard";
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
  return shareCard({ title: name, line: bio, button: `Smile to pay ${profile?.slug ?? ""}`, bg, accent });
}
