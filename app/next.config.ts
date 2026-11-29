import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";
const rpc = (process.env.NEXT_PUBLIC_RPC_URLS || (process.env.NEXT_PUBLIC_NETWORK === "testnet" ? "https://rpc4testnet.qie.digital,https://rpc5testnet.qie.digital" : dev ? "http://127.0.0.1:8545" : [1, 2, 3, 4, 5].map((n) => `https://rpc${n}mainnet.qie.digital`).join(",")))
  .split(",")
  .map((u) => new URL(u).origin)
  .join(" ");

/**
 * The page may only run its own scripts and talk to itself and the chain. If the app were ever tampered with by an
 * injected script, this is what stops that script from being loaded from somewhere else.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${rpc}${dev ? " ws://localhost:3210" : ""}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // A second build (the public mainnet one) can live beside the local test build without overwriting it.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  devIndicators: false,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "publickey-credentials-get=(self), publickey-credentials-create=(self), camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
