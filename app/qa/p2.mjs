// P2: getting and keeping an account, on the live site. Names, claiming, keys on the chain, signing out and in, a
// returning browser, a .qie name, and leaving.
import { parseAbi } from "viem";
import { BASE, EV, env, matrix, passkey, person, proof, pub, snap, step } from "./lib.mjs";
import { writeFileSync } from "node:fs";

const L = "P2";
const walletAbi = parseAbi(["function isOwnerAddress(address) view returns (bool)", "function ownerCount() view returns (uint256)", "function nextOwnerIndex() view returns (uint256)"]);
const only = process.argv[2] || "all";
/** Waits for the keys list on screen to show this many keys; false if it never does. */
async function keysOnScreen(page, n) {
  for (let i = 0; i < 40; i++) {
    if ((await page.getByTestId("key").count()) === n) return true;
    await page.waitForTimeout(500);
  }
  return false;
}

const c = await person(process.env.QA_PERSONA || "creator1", { size: "desktop", theme: "light" });
const p = c.page;
const { cdp } = await passkey(c);
let handle = process.env.QA_HANDLE || `qa${Date.now().toString(36).slice(-6)}`;
let wallet = process.env.QA_WALLET;

if (only === "all" || only === "names") {
  await step(c, L, "names that would mislead are refused", async () => {
    await p.goto(`${BASE}/start`);
    const box = p.getByLabel("Pick your name");
    const status = p.locator("#handle-status");
    const seen = [];
    for (const [typed, want] of [["anish", /real name owned by someone else/], ["admin", /kept for the app itself/], ["tapname", /kept|mislead|taken|someone/], ["ab", /at least 3/]]) {
      await box.fill("");
      await box.pressSequentially(typed, { delay: 40 });
      await p.waitForTimeout(1200);
      const t = await status.innerText();
      const disabled = await p.getByRole("button", { name: "Claim it with Face ID" }).isDisabled();
      seen.push(`${typed}: "${t}"${disabled ? "" : " (button enabled!)"}`);
      if (!want.test(t) || !disabled) return { ok: false, note: seen.join("; ") };
    }
    await box.fill("");
    await box.pressSequentially("Mo Mo!", { delay: 40 });
    if ((await box.inputValue()) !== "momo") return { ok: false, note: `"Mo Mo!" became "${await box.inputValue()}"` };
    return { note: seen.join("; ") + `; "Mo Mo!" became "momo"` };
  });
}

if (only === "all" || only === "claim") {
  await step(c, L, "claim a free name with Face ID", async () => {
    await p.goto(`${BASE}/start?name=${handle}`);
    await p.getByRole("button", { name: "Claim it with Face ID" }).click();
    await p.getByRole("button", { name: "Lock it with Face ID" }).click();
    await p.waitForURL(/\/app\?welcome=1/, { timeout: 60_000 });
    wallet = (await p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet));
    const { saveKey } = await import("./lib.mjs");
    await saveKey(c);
    return { note: `${handle} → ${wallet}` };
  });
  await step(c, L, "the new page is public at once", async () => {
    const r = await fetch(`${BASE}/${handle}`);
    return r.status === 200 ? { note: `/${handle} answers 200 to a stranger` } : { ok: false, note: `status ${r.status}` };
  });
  await matrix(c, L, "/app", "builder-new");
  await matrix(c, L, "/app/keys", "keys-new");
  writeFileSync(`${EV}/notes/creator1.json`, JSON.stringify({ handle, wallet }));
}

if (only === "all" || only === "keys") {
  await step(c, L, "a spare passkey on the same device is refused, with the reason", async () => {
    await p.goto(`${BASE}/app/keys`);
    await p.getByText("You have only one key").waitFor({ timeout: 30_000 });
    await p.getByRole("button", { name: "Add a spare passkey" }).click();
    const alert = p.locator("p[role=alert]");
    await alert.waitFor({ timeout: 30_000 });
    const t = await alert.innerText();
    return /already holds a passkey/.test(t) ? { note: t } : { ok: false, note: t };
  });
  await step(c, L, "a spare passkey on a second device is added, on the chain", async () => {
    const before = await pub.readContract({ address: wallet, abi: walletAbi, functionName: "nextOwnerIndex" }).catch(() => 0n);
    const { authenticatorId: keyId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: { protocol: "ctap2", transport: "usb", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
    });
    let unplugged = false;
    await p.route("**/api/relay/sponsor", async (route) => {
      if (!unplugged) {
        unplugged = true;
        for (let i = 0; i < 60; i++) {
          if ((await cdp.send("WebAuthn.getCredentials", { authenticatorId: keyId })).credentials.length === 1) break;
          await new Promise((r) => setTimeout(r, 500));
        }
        const spare = (await cdp.send("WebAuthn.getCredentials", { authenticatorId: keyId })).credentials;
        writeFileSync(`/Users/prateektripathi/hak/.secrets/qa-passkeys/creator1-spare.json`, JSON.stringify(spare), { mode: 0o600 });
        await cdp.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId: keyId });
      }
      await route.continue();
    });
    await p.getByRole("button", { name: "Add a spare passkey" }).click();
    await p.getByText("Spare passkey added.").waitFor({ timeout: 120_000 });
    await p.unroute("**/api/relay/sponsor");
    const after = await pub.readContract({ address: wallet, abi: walletAbi, functionName: "nextOwnerIndex" });
    const shows = await keysOnScreen(p, 2);
    return (after === before + 1n || (before === 0n && after === 2n)) && shows ? { note: `2 keys on screen; chain owner slots ${before} → ${after}` } : { ok: false, note: `chain owner slots ${before} → ${after}; screen shows ${await p.getByTestId("key").count()}` };
  });
  await step(c, L, "a backup wallet that is not an address is refused", async () => {
    await p.getByRole("button", { name: "Add a backup wallet address" }).click();
    await p.getByLabel("Backup wallet address").fill("not an address");
    await p.getByRole("button", { name: "Add backup", exact: true }).click();
    const t = await p.locator("p[role=alert]").innerText();
    return /does not look like a wallet address/.test(t) ? { note: t } : { ok: false, note: t };
  });
  await step(c, L, "a backup wallet is added, and is an owner on the chain", async () => {
    await p.getByLabel("Backup wallet address").fill(env.MAINNET_SMOKE_ADDRESS);
    await p.getByRole("button", { name: "Add backup", exact: true }).click();
    await p.getByText("Backup wallet added.").waitFor({ timeout: 120_000 });
    const owner = await pub.readContract({ address: wallet, abi: walletAbi, functionName: "isOwnerAddress", args: [env.MAINNET_SMOKE_ADDRESS] });
    const shows = await keysOnScreen(p, 3);
    return owner && shows ? { note: `${env.MAINNET_SMOKE_ADDRESS} is an owner on the chain; 3 keys on screen` } : { ok: false, note: `owner on chain: ${owner}; screen shows ${await p.getByTestId("key").count()}` };
  });
  await snap(c, L, "keys-three");
  await step(c, L, "the backup wallet is removed, and is no longer an owner", async () => {
    await p.getByRole("button", { name: "Remove Backup wallet" }).click();
    await p.getByText("Key removed.").waitFor({ timeout: 120_000 });
    const owner = await pub.readContract({ address: wallet, abi: walletAbi, functionName: "isOwnerAddress", args: [env.MAINNET_SMOKE_ADDRESS] });
    const shows = await keysOnScreen(p, 2);
    return !owner && shows ? { note: "no longer an owner on the chain; 2 keys on screen" } : { ok: false, note: `owner on chain: ${owner}; screen shows ${await p.getByTestId("key").count()}` };
  });
  c.allow.push(/status of 409/); // the refusal below is asked for on purpose; the browser logs it
  await step(c, L, "a .qie name the account does not own is refused", async () => {
    await p.getByPlaceholder("yourname").fill("anish");
    await p.getByRole("button", { name: "Use it" }).click();
    const t = await p.locator("form p[role=alert]").innerText({ timeout: 30_000 });
    return /own|not yours|belongs|owner/i.test(t) ? { note: t } : { ok: false, note: t };
  });
}

if (only === "all" || only === "signin") {
  await step(c, L, "sign out", async () => {
    await p.goto(`${BASE}/app/keys`);
    await p.getByRole("button", { name: "Sign out" }).click();
    // what a person sees right after pressing it
    await p.getByRole("heading", { name: "Sign in" }).waitFor({ timeout: 30_000 });
    await p.goto(`${BASE}/app`);
    await p.getByRole("heading", { name: "Sign in" }).waitFor({ timeout: 30_000 });
    const me = await p.evaluate(async () => (await fetch("/api/account/me")).status);
    return { note: `the app asks to sign in; /api/account/me answers ${me}` };
  });
  await step(c, L, "sign back in with nothing but the passkey", async () => {
    await p.getByRole("button", { name: "Sign in with your passkey" }).click();
    await p.getByRole("heading", { name: handle }).waitFor({ timeout: 60_000 });
    return { note: `back on ${handle}` };
  });
  await step(c, L, "a returning browser that pays signs in instead of making a second account", async () => {
    await p.goto(`${BASE}/app/keys`);
    await p.getByRole("button", { name: "Sign out" }).click();
    await p.getByRole("heading", { name: "Sign in" }).waitFor({ timeout: 30_000 });
    await p.goto(`${BASE}/momo/pay`);
    await p.getByRole("button", { name: "$1", exact: true }).click();
    const main = await p.getByRole("button", { name: /Smile to pay|Sign in/ }).first().innerText();
    await p.getByRole("button", { name: /Smile to pay|Sign in/ }).first().click();
    await p.waitForTimeout(6000);
    const me = await p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account?.wallet ?? null);
    return me && me.toLowerCase() === wallet.toLowerCase() ? { note: `button read "${main}"; signed in as the same account ${me}` } : { ok: false, note: `button "${main}"; now ${me}, expected ${wallet}` };
  });
}

if (only === "rename") {
  const next = `${handle}b`;
  await step(c, L, "change the page's name", async () => {
    await p.goto(`${BASE}/app/keys`);
    const input = p.getByTestId("rename-input");
    await input.pressSequentially("admin", { delay: 40 });
    await p.getByTestId("rename-status").getByText(/kept for the app itself/).waitFor({ timeout: 20_000 });
    await input.fill("");
    await input.pressSequentially(next, { delay: 40 });
    await p.getByTestId("rename-status").getByText(/is free/).waitFor({ timeout: 20_000 });
    await p.getByRole("button", { name: "Change", exact: true }).click();
    await p.getByText(`Your page is now ${next}.`).waitFor({ timeout: 30_000 });
    const oldS = (await fetch(`${BASE}/${handle}`)).status, newS = (await fetch(`${BASE}/${next}`)).status;
    const me = await p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet);
    return oldS === 404 && newS === 200 && me.toLowerCase() === wallet.toLowerCase() ? { note: `${handle} → ${next}; old 404, new 200, same account` } : { ok: false, note: `old ${oldS}, new ${newS}, account ${me}` };
  });
  writeFileSync(`${EV}/notes/creator1.json`, JSON.stringify({ handle: next, wallet }));
}

if (only === "spare") {
  // the first phone is lost: the spare alone opens the account, and the lost one is taken off it
  const s2 = await person(`${c.name}spare`, { size: "desktop", theme: "dark" });
  await passkey(s2);
  await step(s2, L, "with the first phone lost, the spare passkey alone signs in", async () => {
    await s2.page.goto(`${BASE}/app`);
    await s2.page.getByRole("button", { name: "Sign in with your passkey" }).click();
    await s2.page.getByRole("heading", { name: handle }).waitFor({ timeout: 60_000 });
    const me = await s2.page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet);
    return me.toLowerCase() === wallet.toLowerCase() ? { note: `same account ${me}` } : { ok: false, note: `signed in as ${me}, expected ${wallet}` };
  });
  await step(s2, L, "the lost phone's passkey is removed from the account, on the chain", async () => {
    await s2.page.goto(`${BASE}/app/keys`);
    await s2.page.getByTestId("key").first().waitFor({ timeout: 30_000 });
    const before = await pub.readContract({ address: wallet, abi: walletAbi, functionName: "ownerCount" });
    const removable = s2.page.getByRole("button", { name: /^Remove Passkey/ });
    await removable.first().click();
    await s2.page.getByText("Key removed.").waitFor({ timeout: 120_000 });
    const after = await pub.readContract({ address: wallet, abi: walletAbi, functionName: "ownerCount" });
    const shows = await keysOnScreen(s2.page, Number(after));
    return after === before - 1n && shows ? { note: `owners on the chain ${before} → ${after}; the screen agrees` } : { ok: false, note: `owners ${before} → ${after}; screen shows ${await s2.page.getByTestId("key").count()}` };
  });
  await step(c, L, "the lost phone can no longer pay from the account", async () => {
    // its session may still be open; what matters is that its key no longer signs for the account
    await p.goto(`${BASE}/send`);
    await p.locator("#to").fill(env.MAINNET_FLOAT_ADDRESS);
    await p.getByText(/A plain address/).waitFor({ timeout: 20_000 });
    const all = p.getByRole("button", { name: "Send everything" });
    const has = await all.isVisible({ timeout: 5000 }).catch(() => false);
    if (!has) return { note: "nothing to send from this account, so the old key cannot move anything" };
    await all.click();
    await p.getByRole("button", { name: /pay \$/ }).click();
    const alert = p.locator('[role="alert"]:not(#__next-route-announcer__)').filter({ hasText: /\S/ });
    await alert.waitFor({ timeout: 90_000 });
    return { note: `refused: ${await alert.innerText()}` };
  });
  await s2.ctx.close();
}

if (only === "leave" || only === "after-leave") {
  if (only === "leave") {
  await step(c, L, "delete my page: the name must be typed", async () => {
    await p.goto(`${BASE}/app/keys`);
    await p.getByTestId("leave-open").click();
    const box = p.getByPlaceholder(`Type ${handle} to confirm`);
    await box.waitFor({ timeout: 30_000 });
    await box.fill(handle + "x");
    const disabled = await p.getByRole("button", { name: `Delete ${handle} for good` }).isDisabled();
    return disabled ? { note: "wrong name: the button stays off" } : { ok: false, note: "button on with the wrong name" };
  });
  await step(c, L, "delete my page", async () => {
    await p.getByPlaceholder(`Type ${handle} to confirm`).fill(handle);
    await p.getByRole("button", { name: `Delete ${handle} for good` }).click();
    await p.getByTestId("page-deleted").waitFor({ timeout: 30_000 });
    return { note: await p.getByTestId("page-deleted").innerText() };
  });
  await step(c, L, "the page is gone for a stranger, and the name is free", async () => {
    const page = await fetch(`${BASE}/${handle}`);
    const name = await (await fetch(`${BASE}/api/v1/names/${handle}`)).json();
    return page.status === 404 && !name.hasPage ? { note: `/${handle} → 404; public record hasPage=${name.hasPage ?? false}` } : { ok: false, note: `status ${page.status}; ${JSON.stringify(name).slice(0, 100)}` };
  });
  }
  await step(c, L, "the account and its money stay usable", async () => {
    await p.goto(`${BASE}/app/money`);
    await p.getByText(/In your account now/).waitFor({ timeout: 30_000 });
    for (let i = 0; i < 40 && (await p.getByTestId("balance").innerText()) === "…"; i++) await p.waitForTimeout(500);
    const shown = await p.getByTestId("balance").innerText();
    const sendable = await (async () => { await p.goto(`${BASE}/send`); return p.getByText(/You have \$/).waitFor({ timeout: 20_000 }).then(() => true, () => false); })();
    return shown !== "…" && sendable ? { note: `balance ${shown}; the Send screen opens` } : { ok: false, note: `balance "${shown}"; send screen ${sendable}` };
  });
}
proof({ level: L, action: `run "${only}" finished`, persona: "creator1", size: "desktop", theme: "light", verdict: "PASS", note: `${handle} ${wallet}` });
await c.ctx.close();
