import type { Metadata, Viewport } from "next";
import { Mochiy_Pop_One, Zen_Maru_Gothic } from "next/font/google";
import { AccountProvider } from "@/lib/account";
import Link from "next/link";
import { NETWORK, PRODUCT } from "@/lib/config";
import "./globals.css";

const mochiy = Mochiy_Pop_One({ weight: "400", subsets: ["latin"], variable: "--font-mochiy", display: "swap" });
const zen = Zen_Maru_Gothic({ weight: ["500", "700", "900"], subsets: ["latin"], variable: "--font-zen", display: "swap" });

export const metadata: Metadata = {
  // share previews (link cards on X, Telegram, WhatsApp) need absolute addresses on the public site
  metadataBase: new URL((process.env.ORIGINS || "http://localhost:3210").split(",")[0]),
  title: { default: `${PRODUCT.name}: ${PRODUCT.tagline}`, template: `%s · ${PRODUCT.name}` },
  description: "One cute page for your links, treats and shop. People pay you by name with their face. No wallet app, no secret words, no gas.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fff6ec" },
    { media: "(prefers-color-scheme: dark)", color: "#2a1f2e" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${mochiy.variable} ${zen.variable}`}>
      <body>
        {NETWORK === "testnet" && (
          <div role="note" data-testid="testnet-bar" style={{ background: "#3b2a3a", color: "#fff6ec", textAlign: "center", fontSize: 12.5, fontWeight: 800, padding: "6px 12px" }}>
            QIE testnet: test money only, worth nothing. <Link href="/proof" style={{ color: "#ffd3e0" }}>What is real here</Link>
          </div>
        )}
        <AccountProvider>{children}</AccountProvider>
      </body>
    </html>
  );
}
