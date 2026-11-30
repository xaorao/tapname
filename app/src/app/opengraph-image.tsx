import { PRODUCT } from "@/lib/config";
import { shareCard } from "@/lib/sharecard";

export const runtime = "nodejs";
export const alt = `${PRODUCT.name}: pay anyone by name, with your face`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The picture shown when the site's own link is shared. */
export default function Image() {
  return shareCard({ title: "Pay anyone by name", line: "With your face. No wallet app, no secret words, no gas. The money goes straight to them.", button: "Claim your name", bg: "#ffd3e0", accent: "#ff9dbb" });
}
