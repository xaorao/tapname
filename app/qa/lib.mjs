// The human QA harness: real, visible browser windows, one profile per person, driven by clicks and typing, with
// every step photographed, the console and network watched, the chain read, and a proof line written.
import { chromium, devices } from "@playwright/test";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { createPublicClient, createWalletClient, fallback, formatEther, http, parseAbi } from "viem";
import { mnemonicToAccount, privateKeyToAccount } from "viem/accounts";

export const ROOT = "/Users/prateektripathi/hak";
export const BASE = process.env.QA_BASE || "https://tapname.vercel.app";
export const RUN = process.env.QA_RUN || "2026-11-30";
export const EV = `${ROOT}/qa-evidence/${RUN}`;
const PROFILES = `${ROOT}/.qa/profiles`;
const KEYS = `${ROOT}/.secrets/qa-passkeys`;
for (const d of [EV, `${EV}/notes`, `${EV}/screenshots`, `${EV}/videos`, `${EV}/tx-links`, PROFILES, KEYS]) mkdirSync(d, { recursive: true });

export const D = JSON.parse(readFileSync(`${ROOT}/app/src/lib/deployment-mainnet.json`, "utf8"));
const RPCS = [1, 2, 3, 4, 5].map((n) => `https://rpc${n}mainnet.qie.digital`);
export const chain = { id: 1990, name: "QIE", nativeCurrency: { name: "QIE", symbol: "QIE", decimals: 18 }, rpcUrls: { default: { http: RPCS } } };
export const pub = createPublicClient({ chain, transport: fallback(RPCS.map((u) => http(u, { retryCount: 3 }))), cacheTime: 0 });

export const env = Object.fromEntries(
  readFileSync(`${ROOT}/.secrets/mainnet.env`, "utf8")
    .split("\n")
    .map((l) => l.match(/^([A-Z0-9_]+)=(.*)$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2].replace(/^"|"$/g, "")]),
);

export const receiptsAbi = parseAbi([
  "function count() view returns (uint256)",
  "function get(uint256 id) view returns ((address source, address payer, address payee, address token, uint128 amount, uint128 fee, uint64 time, bytes32 ref))",
]);
export const receiptCount = () => pub.readContract({ address: D.receipts, abi: receiptsAbi, functionName: "count" });
export const receipt = (id) => pub.readContract({ address: D.receipts, abi: receiptsAbi, functionName: "get", args: [BigInt(id)] });
export const bal = (a) => pub.getBalance({ address: a });
export const qie = (wei) => Number(formatEther(wei)).toFixed(6);

// ---------- records ----------
const stamp = () => new Date().toISOString().replace("T", " ").slice(0, 19);
export function proof(line) {
  const row = { at: stamp(), ...line };
  appendFileSync(`${EV}/notes/proof.jsonl`, JSON.stringify(row) + "\n");
  const ref = line.tx ? `[tx](https://mainnet.qie.digital/tx/${line.tx})` : line.ref ?? "";
  appendFileSync(
    `${EV}/notes/proof.md`,
    `- [${line.verdict === "PASS" ? "x" : " "}] **${line.level} · ${line.action}** · ${line.persona} · ${line.size}/${line.theme} · ${ref} · ${line.verdict}${line.note ? " · " + line.note : ""}${line.shot ? " · `" + line.shot.replace(EV + "/", "") + "`" : ""}\n`,
  );
  console.log(`${line.verdict.padEnd(7)} ${line.level} ${line.persona} ${line.size}/${line.theme} ${line.action}${line.note ? " | " + line.note : ""}`);
}
export function money(line) {
  appendFileSync(`${EV}/notes/money.md`, `- ${stamp()} ${line}\n`);
  console.log("MONEY", line);
}
export function confusion(line) {
  appendFileSync(`${EV}/notes/confusion-log.md`, `- ${stamp()} ${line}\n`);
}

// ---------- wallets we hold ----------
const qaPhrase = readFileSync(`${ROOT}/.secrets/qa-wallet.env`, "utf8").match(/QA_WALLET_MNEMONIC="([^"]+)"/)?.[1];
export const wallets = {
  ...(qaPhrase ? { qa: mnemonicToAccount(qaPhrase) } : {}),
  float: privateKeyToAccount(env.MAINNET_FLOAT_KEY),
  deployer: privateKeyToAccount(env.MAINNET_DEPLOYER_KEY),
  smoke: privateKeyToAccount(env.MAINNET_SMOKE_KEY),
};
export async function send(from, to, wei, why) {
  const client = createWalletClient({ chain, transport: fallback(RPCS.map((u) => http(u, { retryCount: 3 }))), account: wallets[from] });
  // "all": everything except what the transfer's own gas costs, with room to spare
  if (wei === "all") {
    const price = await pub.getGasPrice();
    // keep a little back for this wallet's own later network fees (token transfers need more than 21,000 gas)
    wei = (await bal(wallets[from].address)) - 21_000n * price * 3n - 10n ** 16n;
    if (wei <= 0n) { money(`${from} had nothing above its gas reserve to return (${why})`); return null; }
  }
  // the trial fund always keeps one newcomer's grant ($1.10, about 6.6 QIE today) and a margin for its gas
  if (from === "float" && (await bal(wallets.float.address)) - wei < 7n * 10n ** 18n) {
    throw new Error(`refused: this would leave the trial fund under one newcomer's grant (${why})`);
  }
  const hash = await client.sendTransaction({ to, value: wei, type: "legacy" });
  const r = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
  if (r.status !== "success") throw new Error(`send ${from} -> ${to} failed ${hash}`);
  money(`${from} → ${to} ${qie(wei)} QIE (${why}) [tx](https://mainnet.qie.digital/tx/${hash})`);
  return hash;
}

// ---------- browsers ----------
const SIZES = {
  phone: { ...devices["Pixel 7"] },
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
};

/** One person: a visible browser window with its own profile, at one size and theme. */
export async function person(name, { size = "phone", theme = "light", video = true, extension = null } = {}) {
  const dir = `${PROFILES}/${name}-${size}`;
  const { defaultBrowserType, ...dev } = SIZES[size];
  void defaultBrowserType;
  const ctx = await chromium.launchPersistentContext(dir, {
    headless: process.env.QA_HEADLESS === "1",
    ...dev,
    colorScheme: theme,
    recordVideo: video ? { dir: `${EV}/videos/${name}`, size: dev.viewport } : undefined,
    // the real QIE Wallet extension, loaded only into the profile that tests it
    args: ["--window-position=40,40", ...(extension ? [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`] : [])],
  });
  const who = { name, size, theme, ctx, problems: [], n: 0, allow: [] };
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  await watch(who, page);
  who.page = page;
  return who;
}

export async function watch(who, page) {
  page.on("console", (m) => {
    if (m.type() === "error") who.problems.push(`console: ${m.text().slice(0, 200)}`);
  });
  page.on("pageerror", (e) => who.problems.push(`pageerror: ${e.message.slice(0, 200)}`));
  page.on("requestfailed", (r) => {
    const why = r.failure()?.errorText ?? "";
    if (!/ERR_ABORTED/.test(why)) who.problems.push(`requestfailed: ${r.url().slice(0, 120)} ${why}`);
  });
  page.on("response", (r) => {
    if (r.status() >= 500) who.problems.push(`http ${r.status()}: ${r.url().slice(0, 120)}`);
  });
}

/** Gives the person's page a passkey device that answers the way Face ID does, holding their saved key if any. */
export async function passkey(who, page = who.page, verified = true) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: verified, automaticPresenceSimulation: true },
  });
  const file = `${KEYS}/${who.name}.json`;
  if (existsSync(file)) for (const c of JSON.parse(readFileSync(file, "utf8"))) await cdp.send("WebAuthn.addCredential", { authenticatorId, credential: c });
  who.cdp = cdp;
  who.authenticatorId = authenticatorId;
  return { cdp, authenticatorId };
}
/** Keeps the person's passkey so their account can be opened again to sweep leftovers back. */
export async function saveKey(who) {
  const { credentials } = await who.cdp.send("WebAuthn.getCredentials", { authenticatorId: who.authenticatorId });
  const file = `${KEYS}/${who.name}.json`;
  writeFileSync(file, JSON.stringify(credentials));
  chmodSync(file, 0o600);
  return credentials.length;
}
export async function setVerified(who, yes) {
  await who.cdp.send("WebAuthn.setUserVerified", { authenticatorId: who.authenticatorId, isUserVerified: yes });
}

/** Photographs the screen as it is now and returns the file. */
export async function snap(who, level, label, page = who.page) {
  who.n++;
  const dir = `${EV}/screenshots/${level}`;
  mkdirSync(dir, { recursive: true });
  const file = `${dir}/${who.name}-${who.size}-${who.theme}-${String(who.n).padStart(3, "0")}-${label.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`;
  await page.screenshot({ path: file, fullPage: true }).catch(() => page.screenshot({ path: file }));
  return file;
}

/**
 * One step: do it, photograph it, check the console and network, check the truth it returns, and write the line.
 * `fn` returns { ok, note, tx, ref } after reading the source of truth; anything thrown is a FAIL.
 */
export async function step(who, level, action, fn, { label } = {}) {
  const before = who.problems.length;
  let out = {};
  let verdict = "PASS";
  try {
    out = (await fn()) ?? {};
    if (out.ok === false) verdict = "FAIL";
  } catch (e) {
    verdict = "FAIL";
    out.note = (e.message || String(e)).split("\n")[0].slice(0, 300);
  }
  await who.page.waitForTimeout(400);
  const shot = await snap(who, level, label ?? action);
  const fresh = who.problems.slice(before).filter((p) => !who.allow.some((re) => re.test(p)));
  if (fresh.length) {
    verdict = verdict === "PASS" ? "FAIL" : verdict;
    out.note = [out.note, `console/network: ${fresh.slice(0, 3).join(" ; ")}`].filter(Boolean).join(" | ");
  }
  proof({ level, action, persona: who.name, size: who.size, theme: who.theme, verdict, note: out.note, tx: out.tx, ref: out.ref, shot });
  return { verdict, shot, ...out };
}

/** The same screen at every size and theme, for the eye: opens the address as this person and photographs it. */
export async function matrix(who, level, path, label) {
  const shots = [];
  const state = await who.ctx.storageState();
  const b = await chromium.launch({ headless: true });
  for (const size of ["phone", "desktop"]) {
    for (const theme of ["light", "dark"]) {
      const { defaultBrowserType, ...dev } = SIZES[size];
      void defaultBrowserType;
      const ctx = await b.newContext({ ...dev, colorScheme: theme, storageState: state });
      const p = await ctx.newPage();
      const probs = [];
      p.on("pageerror", (e) => probs.push(e.message));
      p.on("console", (m) => m.type() === "error" && !/404/.test(m.text()) && probs.push(m.text()));
      await p.goto(BASE + path, { waitUntil: "domcontentloaded" });
      await p.waitForLoadState("networkidle").catch(() => {});
      await p.waitForTimeout(800);
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const dir = `${EV}/screenshots/${level}/matrix`;
      mkdirSync(dir, { recursive: true });
      const file = `${dir}/${label}-${size}-${theme}.png`;
      await p.screenshot({ path: file, fullPage: true });
      shots.push(file);
      proof({ level, action: `screen ${label} (${path})`, persona: who.name, size, theme, verdict: probs.length || wide > 1 ? "FAIL" : "PASS", note: [probs[0], wide > 1 ? `scrolls sideways ${wide}px` : ""].filter(Boolean).join(" | ") || undefined, shot: file });
      await ctx.close();
    }
  }
  await b.close();
  return shots;
}

/** Makes a labelled sheet of several screenshots so they can be read together. */
export function sheet(files, out) {
  writeFileSync(`${out}.list`, files.join("\n"));
  return out;
}

/**
 * A stand-in for QIE Wallet in this person's browser, backed by a key we hold: it announces itself the way QIE Wallet
 * does and answers the way QIE's integration guide says. Used where the owner of a page must be a wallet whose money
 * we can hand back; the real extension is tested on its own level.
 */
export async function standInWallet(who, key) {
  const account = privateKeyToAccount(key);
  const client = createWalletClient({ chain, transport: fallback(RPCS.map((u) => http(u, { retryCount: 3 }))), account });
  const asked = [];
  await who.ctx.exposeFunction("__tnWallet", async (method, params) => {
    try {
      switch (method) {
        case "eth_requestAccounts":
        case "eth_accounts":
          return { result: [account.address] };
        case "eth_chainId":
          return { result: "0x7c6" };
        case "wallet_switchEthereumChain":
          return { result: null };
        case "personal_sign": {
          asked.push({ method, text: Buffer.from(params[0].slice(2), "hex").toString() });
          return { result: await account.signMessage({ message: { raw: params[0] } }) };
        }
        case "eth_sendTransaction": {
          const tx = params[0];
          asked.push({ method, to: tx.to, value: tx.value, data: tx.data });
          const hash = await client.sendTransaction({ to: tx.to, value: BigInt(tx.value ?? "0x0"), data: tx.data, type: "legacy", gas: tx.gas ? BigInt(tx.gas) : undefined });
          money(`stand-in wallet ${account.address.slice(0, 8)} sent a transaction the page asked for [tx](https://mainnet.qie.digital/tx/${hash})`);
          return { result: hash };
        }
        default:
          return { error: { code: 4200, message: `${method} is not supported` } };
      }
    } catch (e) {
      return { error: { code: -32603, message: e.message } };
    }
  });
  await who.ctx.addInitScript(() => {
    const provider = {
      isMetaMask: true,
      request: async ({ method, params }) => {
        const r = await window.__tnWallet(method, params ?? []);
        if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
        return r.result;
      },
      on: () => undefined,
      removeListener: () => undefined,
    };
    window.qie = provider;
    const announce = () =>
      window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "0b8d2c3e-6d1f-4f0a-9d55-7c1f2a1b9e10", name: "QIE Wallet", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>", rdns: "me.qiewallet" }, provider }) }));
    window.addEventListener("eip6963:requestProvider", announce);
    announce();
  });
  return { address: account.address, asked };
}

export const qusdcAbi = parseAbi(["function balanceOf(address) view returns (uint256)", "function transfer(address to, uint256 amount) returns (bool)"]);
export const qusdc = (a) => pub.readContract({ address: D.qusdc, abi: qusdcAbi, functionName: "balanceOf", args: [a] });
export async function sendQusdc(from, to, amount, why) {
  const client = createWalletClient({ chain, transport: fallback(RPCS.map((u) => http(u, { retryCount: 3 }))), account: wallets[from] });
  const hash = await client.writeContract({ address: D.qusdc, abi: qusdcAbi, functionName: "transfer", args: [to, amount], type: "legacy", gas: 120_000n });
  const r = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
  if (r.status !== "success") throw new Error(`QUSDC send failed ${hash}`);
  money(`${from} → ${to} ${(Number(amount) / 1e6).toFixed(6)} QUSDC (${why}) [tx](https://mainnet.qie.digital/tx/${hash})`);
  return hash;
}
