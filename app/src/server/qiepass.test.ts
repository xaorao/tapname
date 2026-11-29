import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { clearPassCache, passConfig, passHeaders, passStatus } from "./qiepass";

/**
 * QIE Pass, against a stand-in service built from the request shape read in other teams' code. It checks our side:
 * what we send, how we read each kind of answer, and that nothing but QIE's literal "true" shows the mark.
 * It does NOT prove QIE's real service behaves this way; that needs partner keys.
 */
const SECRET = "sk_test_secret";
const KEY = "pk_test_key";
const WALLET = "0x1111111111111111111111111111111111111111" as const;
let server: Server;
let base = "";
let mode: "normal" | "down" | "slow" | "garbage" | "truthy" = "normal";
const verified = new Set<string>();
const seen: { identifier: string; ok: boolean }[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    const url = new URL(req.url!, "http://x");
    const id = url.searchParams.get("identifier") ?? "";
    const ts = String(req.headers["x-timestamp"]);
    const good =
      url.pathname === "/api/v1/partners/verification-requests/is-verified" &&
      req.headers["x-public-key"] === KEY &&
      Math.abs(Date.now() - Number(ts)) < 300_000 &&
      req.headers["x-signature"] === createHmac("sha256", SECRET).update(KEY + ts).digest("hex");
    seen.push({ identifier: id, ok: good });
    if (mode === "down") return void res.writeHead(503).end("down");
    if (mode === "slow") return void setTimeout(() => res.writeHead(200).end("{}"), 4000);
    if (mode === "garbage") return void res.writeHead(200).end("<html>hello</html>");
    if (!good) return void res.writeHead(401, { "content-type": "application/json" }).end(JSON.stringify({ success: false, message: "bad signature" }));
    const isVerified = mode === "truthy" ? "true" : verified.has(id.toLowerCase());
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ success: true, data: { isVerified } }));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => server.close());
beforeEach(() => {
  clearPassCache();
  verified.clear();
  seen.length = 0;
  mode = "normal";
});

const config = () => ({ baseUrl: base, publicKey: KEY, secret: SECRET });

describe("QIE Pass", () => {
  it("is off without keys, and asks nobody", async () => {
    expect(passConfig({})).toBeNull();
    expect(passConfig({ QIE_PASS_PUBLIC_KEY: KEY })).toBeNull();
    expect(await passStatus(WALLET, "anish", { config: null })).toBe("off");
    expect(seen).toHaveLength(0);
  });

  it("defaults to QIE's live address and takes another from the environment", () => {
    expect(passConfig({ QIE_PASS_PUBLIC_KEY: KEY, QIE_PASS_SECRET_KEY: SECRET })!.baseUrl).toBe("https://pass-api.qie.digital");
    expect(passConfig({ QIE_PASS_PUBLIC_KEY: KEY, QIE_PASS_SECRET_KEY: SECRET, QIE_PASS_BASE_URL: "https://did-stapi.qie.digital/" })!.baseUrl).toBe("https://did-stapi.qie.digital");
  });

  it("signs with the key, the time in milliseconds and a keyed hash of both", () => {
    const h = passHeaders({ publicKey: KEY, secret: SECRET }, 1_700_000_000_123);
    expect(h["X-Timestamp"]).toBe("1700000000123");
    expect(h["X-Signature"]).toBe(createHmac("sha256", SECRET).update(`${KEY}1700000000123`).digest("hex"));
  });

  it("says verified when QIE says the wallet is, and its request passes the service's own check", async () => {
    verified.add(WALLET);
    expect(await passStatus(WALLET, null, { config: config() })).toBe("verified");
    expect(seen).toEqual([{ identifier: WALLET, ok: true }]);
  });

  it("asks for the name first, then the wallet", async () => {
    expect(await passStatus(WALLET, "anish", { config: config() })).toBe("unverified");
    expect(seen.map((s) => s.identifier)).toEqual(["anish.qie", WALLET]);
    clearPassCache();
    seen.length = 0;
    verified.add("anish.qie");
    expect(await passStatus(WALLET, "anish", { config: config() })).toBe("verified");
    expect(seen.map((s) => s.identifier)).toEqual(["anish.qie"]);
  });

  it("says unverified only when QIE says so", async () => {
    expect(await passStatus(WALLET, null, { config: config() })).toBe("unverified");
  });

  it("says unknown, never unverified, when our keys are refused", async () => {
    expect(await passStatus(WALLET, null, { config: { ...config(), secret: "wrong" } })).toBe("unknown");
  });

  it("says unknown when the service is down, slow or answers nonsense", async () => {
    for (const m of ["down", "slow", "garbage"] as const) {
      clearPassCache();
      mode = m;
      verified.add(WALLET);
      expect(await passStatus(WALLET, null, { config: config() }), m).toBe("unknown");
    }
  }, 20_000);

  it("does not accept anything but a literal true", async () => {
    mode = "truthy";
    expect(await passStatus(WALLET, null, { config: config() })).toBe("unknown");
  });

  it("remembers a yes or no for an hour, and asks again soon after an unknown", async () => {
    verified.add(WALLET);
    await passStatus(WALLET, null, { config: config() });
    await passStatus(WALLET, null, { config: config() });
    expect(seen).toHaveLength(1);
    clearPassCache();
    seen.length = 0;
    mode = "down";
    await passStatus(WALLET, null, { config: config() });
    await passStatus(WALLET, null, { config: config() });
    expect(seen).toHaveLength(1); // not hammered while it is down
  });
});
