import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import { generatePrivateKey } from "viem/accounts";
import { TESTNET, addTestWallet, expect, test, uniqueHandle } from "./helpers";

/**
 * The "Verified person" mark, shown end to end against a stand-in for QIE's service on this machine (the local
 * server is started pointing at it; see script/local-prod.sh). The stand-in follows the request shape read in other
 * teams' code. This proves our screens and our reading of each answer; it does not prove QIE's real service.
 */
const KEY = "pk_test_local_stand_in";
const SECRET = "sk_test_local_stand_in";

test("QIE Pass: the mark shows only when QIE says yes, and a page cannot fake it", async ({ page, context, browser, problems, expected, shot }, info) => {
  void problems;
  test.skip(TESTNET, "the testnet server is not started with the QIE Pass stand-in");
  expected.push(/status of 400/, /status of 409/);
  test.setTimeout(120_000);
  const verified = new Set<string>();
  const asked: string[] = [];
  const standIn = createServer((req, res) => {
    const url = new URL(req.url!, "http://x");
    const ts = String(req.headers["x-timestamp"]);
    const good = req.headers["x-public-key"] === KEY && req.headers["x-signature"] === createHmac("sha256", SECRET).update(KEY + ts).digest("hex");
    if (!good) return void res.writeHead(401).end("{}");
    const id = (url.searchParams.get("identifier") ?? "").toLowerCase();
    asked.push(id);
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ success: true, data: { isVerified: verified.has(id) } }));
  });
  await new Promise<void>((r) => standIn.listen(4599, "127.0.0.1", r));
  try {
    // Two people join with wallets. QIE has checked the first and not the second.
    const join = async (c: typeof context, p: typeof page, handle: string) => {
      await p.goto("/start");
      await p.getByRole("button", { name: "Continue with QIE Wallet" }).click();
      await expect(p.getByRole("button", { name: "Claim this name" })).toBeVisible({ timeout: 20_000 });
      await p.getByLabel("Pick your name").fill(handle);
      await p.getByRole("button", { name: "Claim this name" }).click();
      await expect(p).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
    };
    const a = await addTestWallet(context, generatePrivateKey());
    verified.add(a.address.toLowerCase());
    const checked = uniqueHandle("ok");
    await join(context, page, checked);

    const c2 = await browser.newContext({ ...info.project.use });
    const p2 = await c2.newPage();
    const b = await addTestWallet(c2, generatePrivateKey());
    const unchecked = uniqueHandle("no");
    await join(c2, p2, unchecked);

    // The checked person's page and pay screen carry the mark, with its limit in the hover text.
    await page.goto(`/${checked}`);
    const mark = page.getByTestId("verified-person");
    await expect(mark).toHaveText("Verified person · QIE Pass");
    await expect(mark).toHaveAttribute("title", /We did not check, and we do not know who they are/);
    await shot("270-verified-page");
    await page.goto(`/${checked}/pay?amount=300`);
    await expect(page.getByTestId("verified-person")).toBeVisible();
    await shot("271-verified-pay");
    expect(asked).toContain(a.address.toLowerCase());

    // The other person's does not, and nothing they can type gets them one.
    await p2.goto(`/${unchecked}`);
    await expect(p2.getByTestId("verified-person")).toHaveCount(0);
    expect(asked).toContain(b.address.toLowerCase());
    for (const displayName of ["Verified person · QIE Pass", "Bob ✓", "Bob · real name", "Official Bob"]) {
      const res = await p2.request.put("/api/pages", { data: { displayName } });
      expect(res.status(), displayName).toBe(400);
      expect((await res.json()).error).toContain("cannot say it is verified");
    }
    await p2.goto(`/${unchecked}`);
    await expect(p2.getByText(/verified/i)).toHaveCount(0);
    // nor can a new page take a handle that reads like a mark
    const taken = await (await p2.request.get("/api/pages?handle=verified-bob")).json();
    expect(taken).toMatchObject({ ok: false, reason: "That name could be mistaken for a trust mark. Pick another." });
    await c2.close();
    // the limits page says what the mark does and does not mean
    await page.goto("/limits");
    await expect(page.getByText("A verified person mark is QIE's word, not ours")).toBeVisible();
  } finally {
    await new Promise((r) => standIn.close(r));
  }
});

test("QIE Pass: when QIE's service cannot be reached, pages load and show no mark", async ({ page, problems }) => {
  void problems;
  test.skip(TESTNET, "the testnet server is not started with the QIE Pass stand-in");
  // nothing is listening on the stand-in's address now
  const started = Date.now();
  await page.goto("/anish.qie");
  await expect(page.getByText("anish.qie · real name")).toBeVisible();
  await expect(page.getByTestId("verified-person")).toHaveCount(0);
  expect(Date.now() - started).toBeLessThan(8000);
});
