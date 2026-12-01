import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { addPasskeyDevice, expect, sendQie, test, uniqueHandle } from "./helpers";

/**
 * The polish audit. One page is filled with every kind of block, then every screen is opened as a visitor and as
 * the owner, in light and dark. On each: no sideways scroll, no text off screen, a quiet console, no serious
 * accessibility fault, tap targets big enough on a phone. A picture of each is saved to be read by a person.
 */
const soon = (days: number) => {
  const t = new Date(Date.now() + days * 86_400_000);
  t.setUTCMinutes(0, 0, 0);
  return t.toISOString();
};
const id = (n: number) => `audit${String(n).padStart(4, "0")}`;
const BLOCKS = [
  { id: id(1), type: "tips", title: "Send me a treat", amounts: [100, 300, 500], unit: "treat", hidden: false },
  { id: id(2), type: "link", title: "My sticker shop", url: "https://example.com/stickers", hidden: false },
  { id: id(3), type: "text", title: "Commissions open", body: "Pet portraits, two a week. I answer every message within a day.", hidden: false },
  { id: id(4), type: "goal", title: "New drawing tablet", body: "My old one has a crack across the corner.", target: 20_000, amounts: [300, 1000, 2500], hidden: false },
  { id: id(5), type: "product", title: "Sleepy cat sticker pack", body: "Twelve stickers, printable at home.", price: 400, gives: "text", flexible: false, detail: "PDF, 2 pages", limit: 50, endsAt: "", bump: "", hidden: false },
  { id: id(6), type: "club", title: "Cat Club", body: "Sketches every week and a doodle of your pet.", tiers: [{ id: "friend01", name: "Friend", price: 300, perks: "Members-only posts", limit: 0 }, { id: "bestfr01", name: "Best friend", price: 800, perks: "A doodle of your pet every month", limit: 20 }], trialDays: 7, hidden: false },
  { id: id(7), type: "post", title: "This week's sketches", preview: "Three sleepy cats and one very awake one.", audience: `${id(6)}:friend01`, hidden: false },
  { id: id(8), type: "booking", title: "Draw with me", body: "Half an hour, one to one, on a call.", price: 1800, minutes: 30, slots: [soon(3), soon(4), soon(5)], cancelHours: 24, packSessions: 3, packPrice: 4500, hidden: false },
  { id: id(9), type: "ask", title: "Ask me about drawing cats", body: "A written answer, with a sketch if it helps.", price: 500, days: 7, hidden: false },
  { id: id(10), type: "event", title: "Sketch night at the cat cafe", body: "Bring a pencil. Paper and cats provided.", startsAt: soon(10), place: "Cat cafe Mocha, Shibuya", city: "Tokyo", price: 500, capacity: 12, hidden: false },
  { id: id(11), type: "stamps", title: "Regulars' card", per: 300, need: 6, reward: "One free sticker pack", hidden: false },
  { id: id(12), type: "campaign", title: "Help me print my first zine", body: "Forty pages of cats, printed on good paper. If we do not reach the goal, everyone is refunded.", goal: 50_000, endsAt: soon(30), amounts: [500, 1500, 5000], rewards: [{ amount: 500, title: "A thank-you sticker", limit: 100 }, { amount: 1500, title: "A signed zine", limit: 0 }], hidden: false },
  { id: id(13), type: "course", title: "Draw sleepy cats in a week", body: "Seven short lessons, one a day.", price: 1200, lessons: [{ id: "less0001", title: "The round head", free: true, afterDays: 0 }, { id: "less0002", title: "Sleepy eyes", free: false, afterDays: 0 }, { id: "less0003", title: "The whole cat", free: false, afterDays: 7 }], hidden: false },
  { id: id(14), type: "board", title: "Cat people", body: "Say hello, show your drawings.", audience: "", hidden: false },
  { id: id(15), type: "commission", title: "A portrait of your pet", body: "Send me three photos and tell me their favourite spot.", stages: [{ title: "Sketch", price: 1000 }, { title: "Finished piece", price: 2500 }], days: 30, hidden: false },
];

async function check(page: Page, where: string, phone: boolean) {
  if (process.env.QA_INVENTORY) {
    const els = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>("a[href], button, input, textarea, select, summary, [role=button], [role=radio], [role=tab]"))
        .filter((el) => el.getBoundingClientRect().width > 0)
        .map((el) => `${el.tagName.toLowerCase()}${el.getAttribute("type") ? ":" + el.getAttribute("type") : ""} | ${(el.getAttribute("aria-label") || el.textContent || el.getAttribute("placeholder") || el.getAttribute("name") || "").trim().replace(/\s+/g, " ").slice(0, 50)}`),
    );
    (await import("node:fs")).appendFileSync(process.env.QA_INVENTORY, JSON.stringify({ where, path: new URL(page.url()).pathname, els }) + "\n");
  }
  const found = await page.evaluate((isPhone) => {
    const doc = document.documentElement;
    const spilled = Array.from(document.querySelectorAll<HTMLElement>("h1, h2, h3, p, span, a.btn, button.btn, .pill, label"))
      .filter((el) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || getComputedStyle(el).overflow !== "visible" || el.closest("[aria-hidden='true']")) return false;
        return r.right > window.innerWidth + 1 || r.left < -1;
      })
      .map((el) => (el.textContent || "").trim().slice(0, 40));
    // things a thumb must hit
    const small = isPhone
      ? Array.from(document.querySelectorAll<HTMLElement>("a.btn, button.btn, .round-btn, input[type=checkbox], select, input.input"))
          .filter((el) => {
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) return false;
            if (el instanceof HTMLInputElement && el.type === "checkbox") {
              const label = el.closest("label")?.getBoundingClientRect();
              return !label || label.height < 32;
            }
            return r.height < 32;
          })
          .map((el) => `${el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 30)}" ${Math.round(el.getBoundingClientRect().height)}px`)
      : [];
    const raw = /\bundefined\b|\bNaN\b|\[object Object\]|\bnull\b/.test(document.body.innerText) ? document.body.innerText.match(/.{0,30}(undefined|NaN|\[object Object\]|\bnull\b).{0,30}/)?.[0] : null;
    return { wide: doc.scrollWidth - doc.clientWidth, spilled, small, raw };
  }, phone);
  expect.soft(found.wide, `${where}: scrolls sideways`).toBeLessThanOrEqual(1);
  expect.soft(found.spilled, `${where}: text off screen`).toEqual([]);
  expect.soft(found.small, `${where}: tap targets under 32px`).toEqual([]);
  expect.soft(found.raw, `${where}: raw value shown`).toBeFalsy();
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const serious = axe.violations.filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => `${v.id}: ${v.nodes.length}× e.g. ${v.nodes[0].html.slice(0, 110)}`);
  expect.soft(serious, `${where}: accessibility`).toEqual([]);
  if (process.env.QA_CLICK_ALL) await pressEverything(page, where);
}

/**
 * Uses every control on the screen once, each from a fresh load of the screen: a link is followed, a button pressed,
 * a box typed into, a box ticked, a menu changed. What happened is written down, and a control that throws a script
 * error, leads to a server error or does nothing a person could notice is reported. Controls that end or remove
 * something (delete, remove, sign out, cancel and refund) are left to the journeys that exercise them deliberately.
 */
async function pressEverything(page: Page, where: string) {
  const fs = await import("node:fs");
  const url = page.url();
  // Ends or removes something, or changes what later screens show (hiding, moving, publishing): left to the journeys
  // that exercise it on purpose, so every later screen is still there to be checked.
  const SKIP = /delete|remove|sign out|leave|cancel and|decline|stop the stream|give it back|take it back|i cannot come|unpin|^pin$|make (it )?private|hide from discover|delete this/i;
  // Controls that change the page but can be put back at once: each is used, checked, and undone by its opposite.
  const UNDO: [RegExp, (label: string) => string][] = [
    [/^Move (.+) up$/, (l) => l.replace(/ up$/, " down")],
    [/^Move (.+) down$/, (l) => l.replace(/ down$/, " up")],
    // the show switch keeps its name; pressing it again puts the block back
    [/^Show (.+)$/, (l) => l],
  ];
  const count = await page.locator("a[href], button, input, textarea, select, summary").count();
  for (let i = 0; i < count; i++) {
    await page.goto(url);
    await page.waitForLoadState("networkidle").catch(() => undefined);
    const el = page.locator("a[href], button, input, textarea, select, summary").nth(i);
    if (!(await el.isVisible().catch(() => false))) continue;
    const info = await el.evaluate((e) => ({ tag: e.tagName.toLowerCase(), type: e.getAttribute("type") ?? "", label: ((e.getAttribute("aria-label") || e.textContent || e.getAttribute("placeholder") || (e as HTMLInputElement).name || "") as string).trim().replace(/\s+/g, " ").slice(0, 60), href: e.getAttribute("href") ?? "", disabled: (e as HTMLButtonElement).disabled ?? false }));
    const errors: string[] = [];
    const onErr = (e: Error) => errors.push(e.message.slice(0, 120));
    const onRes = (r: import("@playwright/test").Response) => { if (r.status() >= 500) errors.push(`${r.status()} ${r.url().slice(0, 80)}`); };
    page.on("pageerror", onErr);
    page.on("response", onRes);
    let did = "";
    try {
      if (SKIP.test(info.label)) did = "left to its journey";
      else if (info.disabled) did = "disabled here";
      else if (info.tag === "a") {
        if (/^(https?:)?\/\//.test(info.href) && !info.href.includes("localhost")) {
          did = `outside link ${info.href.slice(0, 60)} (${(await page.request.head(info.href).catch(() => null))?.status() ?? "unreached"})`;
        } else {
          const [popup] = await Promise.all([page.context().waitForEvent("page", { timeout: 1500 }).catch(() => null), el.click({ timeout: 5000 })]);
          await page.waitForLoadState("domcontentloaded").catch(() => undefined);
          did = popup ? `opened ${popup.url().slice(0, 60)}` : `went to ${page.url().replace(/^https?:\/\/[^/]+/, "").slice(0, 60)}`;
          await popup?.close();
        }
      } else if (info.tag === "input" && /checkbox|radio/.test(info.type)) { await el.click({ timeout: 5000 }); did = "ticked"; }
      else if (info.tag === "input" && /file/.test(info.type)) { await el.setInputFiles({ name: "test.txt", mimeType: "text/plain", buffer: Buffer.from("test") }); did = "file chosen"; }
      else if (info.tag === "input" || info.tag === "textarea") { await el.fill(/number|decimal/.test(info.type) ? "1" : "test words"); did = "typed into"; }
      else if (info.tag === "select") { const opts = await el.locator("option").count(); if (opts > 1) await el.selectOption({ index: opts - 1 }); did = `chose option ${opts}`; }
      else {
        await el.click({ timeout: 5000 });
        await page.waitForTimeout(400);
        did = "pressed";
        const undo = UNDO.find(([re]) => re.test(info.label));
        if (undo) {
          // the opposite control appears once the change is made; pressing it puts the page back as it was
          await page.waitForTimeout(1200);
          const back = page.locator(`[aria-label="${undo[1](info.label).replace(/"/g, '\\"')}"]`).first();
          if (await back.isVisible().catch(() => false)) { await back.click({ timeout: 5000 }); await page.waitForTimeout(1500); did = "pressed, then put back"; }
          else did = "pressed (first or last place: no opposite to press)";
        }
      }
    } catch (e) {
      did = `could not use: ${(e as Error).message.split("\n")[0].slice(0, 80)}`;
    }
    page.off("pageerror", onErr);
    page.off("response", onRes);
    fs.appendFileSync(process.env.QA_CLICK_ALL!, JSON.stringify({ where, i, ...info, did, errors }) + "\n");
    expect.soft(errors, `${where}: using "${info.label}" broke something`).toEqual([]);
  }
  await page.goto(url);
}

for (const scheme of ["light", "dark"] as const) {
  test(`polish audit of every screen with real content (${scheme})`, async ({ page, context, browser, problems }, info) => {
    void problems;
    test.setTimeout(process.env.QA_CLICK_ALL ? 4 * 3600_000 : 420_000);
    const phone = info.project.name === "phone";
    const dir = `e2e/shots/audit-${info.project.name}-${scheme}`;
    mkdirSync(dir, { recursive: true });
    await page.emulateMedia({ colorScheme: scheme });
    await addPasskeyDevice(context, page);
    const handle = uniqueHandle("aud");
    await page.goto(`/start?name=${handle}`);
    await page.getByRole("button", { name: "Claim it with Face ID" }).click();
    await page.getByRole("button", { name: "Lock it with Face ID" }).click();
    await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
    const saved = await page.evaluate(async (blocks) => (await fetch("/api/pages", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ displayName: "Mochi the cat artist", bio: "Tiny cats and big feelings. Commissions open on weekends.", blocks }) })).status, BLOCKS);
    expect(saved).toBe(200);

    const snap = async (p: Page, path: string, name: string) => {
      const res = await p.goto(path);
      expect.soft(res!.status(), `${path}: status`).toBeLessThan(400);
      await p.waitForLoadState("networkidle");
      await check(p, `${name} (${scheme})`, phone);
      const tag = await p.addStyleTag({ content: ".tabbar { position: static !important; } .bob, .alert-pop { animation: none !important; }" });
      await p.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
      await tag.evaluate((el) => (el as Element).remove());
    };

    // as a visitor with no account
    const vc = await browser.newContext({ ...info.project.use, colorScheme: scheme });
    const v = await vc.newPage();
    const visitorProblems: string[] = [];
    v.on("console", (m) => m.type() === "error" && visitorProblems.push(`${v.url()}: ${m.text()}`));
    v.on("pageerror", (e) => visitorProblems.push(`${v.url()}: ${e.message}`));
    const h = `/${handle}`;
    const visitor: [string, string][] = [
      [h, "v-page"],
      [`${h}/pay?amount=300`, "v-pay"],
      [`${h}/pay?block=${id(4)}`, "v-pay-goal"],
      [`${h}/p/${id(5)}`, "v-product"],
      [`${h}/club/${id(6)}`, "v-club"],
      [`${h}/pay?block=${id(6)}&tier=friend01`, "v-club-join"],
      [`${h}/post/${id(7)}`, "v-post-locked"],
      [`${h}/book/${id(8)}`, "v-booking"],
      [`${h}/book/${id(8)}?slot=${encodeURIComponent(BLOCKS[7].slots![0])}`, "v-booking-pay"],
      [`${h}/book/${id(8)}/pack`, "v-pack-buy"],
      [`${h}/ask/${id(9)}`, "v-ask"],
      [`${h}/e/${id(10)}`, "v-event"],
      [`${h}/pay?block=${id(10)}`, "v-event-pay"],
      [`${h}/fund/${id(12)}`, "v-campaign-not-started"],
      [`${h}/course/${id(13)}`, "v-course"],
      [`${h}/course/${id(13)}/less0001`, "v-lesson-free"],
      [`${h}/course/${id(13)}/less0002`, "v-lesson-locked"],
      [`${h}/course/${id(13)}/buy`, "v-course-buy"],
      [`${h}/board/${id(14)}`, "v-board"],
      [`${h}/hire/${id(15)}`, "v-commission"],
      [`${h}/checkout?amount=1200&order=A-1001&back=https://shop.example/thanks&label=Sticker%20pack`, "v-checkout"],
      [`${h}/wall`, "v-wall"],
      [`${h}/ledger`, "v-ledger"],
      [`${h}/supports`, "v-supports"],
      [`${h}/recap`, "v-recap"],
      ["/discover", "v-discover"],
      ["/discover/events", "v-events"],
      ["/discover/events?city=Tokyo", "v-events-city"],
      ["/developers", "v-developers"],
      ["/limits", "v-limits"],
      ["/proof", "v-proof"],
      ["/", "v-home"],
      ["/start", "v-start"],
      ["/g/aaaaaaaaaa?k=nope", "v-invite-bad"],
      ["/c", "v-claim-empty"],
    ];
    for (const [path, name] of visitor) await snap(v, path, name);
    expect.soft(visitorProblems, "visitor console").toEqual([]);
    await vc.close();

    // as the owner
    const owner: [string, string][] = [
      ["/app", "o-builder"],
      ["/app/look", "o-look"],
      ["/app/share", "o-share"],
      ["/app/widgets", "o-widgets"],
      ["/app/money", "o-money"],
      ["/app/wall", "o-wall"],
      ["/app/keys", "o-keys"],
      ["/app/stats", "o-stats"],
      ["/app/audience", "o-audience"],
      ["/app/developers", "o-developers"],
      ["/app/library", "o-library"],
      ["/app/deals", "o-deals"],
      ["/app/members", "o-members"],
      ["/app/codes", "o-codes"],
      ["/app/orders", "o-orders"],
      ["/app/badges", "o-badges"],
      ["/app/feed", "o-feed"],
      ["/app/groups", "o-groups"],
      ["/app/checkin", "o-checkin"],
      ["/send", "o-send"],
      ["/send/many", "o-send-many"],
      ["/send/stream", "o-send-stream"],
      ["/add-money", "o-add-money"],
      [`${h}/fund/${id(12)}`, "o-campaign"],
      [`${h}/board/${id(14)}`, "o-board"],
      [`${h}/book/${id(8)}`, "o-booking"],
      [`${h}/course/${id(13)}`, "o-course"],
      [`${h}/e/${id(10)}`, "o-event"],
    ];
    for (const [path, name] of owner) await snap(page, path, name);
    // every block's editor opened once, so each editor is seen and checked too
    await page.goto("/app");
    for (const b of BLOCKS) {
      await page.getByRole("button", { name: new RegExp(`^${b.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).click();
      await page.waitForTimeout(250);
      await check(page, `editor ${b.type} (${scheme})`, phone);
      await page.screenshot({ path: `${dir}/e-${b.type}.png`, fullPage: true });
      await page.getByRole("button", { name: new RegExp(`^${b.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).click();
    }
  });
}

test("the pay screen can be used with a keyboard alone, and focus is always visible", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "a keyboard journey is a desktop journey");
  await page.goto("/anish.qie/pay?amount=300");
  await expect(page.getByRole("button", { name: "Smile to pay $3.00" })).toBeVisible();
  const seen: string[] = [];
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press("Tab");
    const f = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      return { name: (el.getAttribute("aria-label") || el.textContent || el.getAttribute("placeholder") || el.tagName).trim().slice(0, 40), ring: cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) >= 2 };
    });
    if (!f) continue;
    expect(f.ring, `focus ring on "${f.name}"`).toBe(true);
    seen.push(f.name);
    if (/Smile to pay/.test(f.name)) break;
  }
  // every control is reached in reading order: close, the amounts, the note, the two choices, then the pay button
  expect(seen[seen.length - 1]).toMatch(/Smile to pay \$3\.00/);
  expect(seen.join(" | ")).toMatch(/\$1.*\$3.*\$5.*Other.*Smile to pay/);
  // the amount can be changed from the keyboard
  await page.keyboard.press("Shift+Tab");
  await page.getByRole("button", { name: "$5", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Smile to pay $5.00" })).toBeVisible();
});

/**
 * The same checks on screens that only fill up once people have done things: a fan follows, tips with a note,
 * joins the club, books a session, asks a question and writes on the board. Then the owner's and the fan's
 * screens are checked in the state real users will see them in, and at the narrowest width the rules require.
 */
test("polish audit of screens filled with real activity, and at 320px wide", async ({ page, context, browser, problems }, info) => {
  void problems;
  test.setTimeout(process.env.QA_CLICK_ALL ? 4 * 3600_000 : 420_000);
  const phone = info.project.name === "phone";
  const dir = `e2e/shots/audit-${info.project.name}-filled`;
  mkdirSync(dir, { recursive: true });
  const claim = async (p: Page, name: string) => {
    await p.goto(`/start?name=${name}`);
    await p.getByRole("button", { name: "Claim it with Face ID" }).click();
    await p.getByRole("button", { name: "Lock it with Face ID" }).click();
    await expect(p).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
    return p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet as string);
  };
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("full");
  await claim(page, handle);
  expect(await page.evaluate(async (blocks) => (await fetch("/api/pages", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ displayName: "Mochi the cat artist", bio: "Tiny cats and big feelings.", showEarnings: true, blocks }) })).status, BLOCKS)).toBe(200);
  const h = `/${handle}`;

  const fc = await browser.newContext({ ...info.project.use });
  const fan = await fc.newPage();
  await addPasskeyDevice(fc, fan);
  const fanHandle = uniqueHandle("fanny");
  const fanWallet = await claim(fan, fanHandle);
  await sendQie(fanWallet as `0x${string}`, "900");
  const pay = async (path: string, button: RegExp, fill?: [string, string]) => {
    await fan.goto(path);
    if (fill) await fan.getByLabel(fill[0]).fill(fill[1]);
    await fan.getByRole("button", { name: button }).click();
  };
  await fan.goto(h);
  await fan.getByRole("button", { name: /^Follow / }).click();
  await expect(fan.getByRole("button", { name: /^Stop following/ })).toBeVisible({ timeout: 30_000 });
  await pay(`${h}/pay?amount=300`, /Smile to pay \$3\.00/, ["Say something nice (optional)", "Your cats make my mornings better. Thank you!"]);
  await expect(fan.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  const receipt = new URL(fan.url()).pathname;
  await pay(`${h}/pay?block=${id(4)}&amount=1000`, /Smile to pay \$10\.00/);
  await expect(fan.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await pay(`${h}/pay?block=${id(6)}&tier=friend01`, /Smile to pay \$3\.00/);
  await expect(fan.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await pay(`${h}/book/${id(8)}?slot=${encodeURIComponent(BLOCKS[7].slots![0])}`, /Smile to pay \$18\.00/);
  await expect(fan).toHaveURL(/\/app\/deals\?opened=1/, { timeout: 60_000 });
  await pay(`${h}/ask/${id(9)}`, /Smile to pay \$5\.00/, ["Your question", "How do you draw sleepy eyes without them looking sad?"]);
  await expect(fan).toHaveURL(/\/app\/deals\?opened=1/, { timeout: 60_000 });
  await fan.goto(`${h}/board/${id(14)}`);
  await fan.getByLabel("Write to the board").fill("Hello everyone! Here is my first cat. Be gentle.");
  await fan.getByRole("button", { name: "Post", exact: true }).click();
  await expect(fan.getByTestId("thread")).toHaveCount(1);

  const snap = async (p: Page, path: string, name: string) => {
    await p.goto(path);
    await p.waitForLoadState("networkidle");
    await check(p, `${name} (filled)`, phone);
    const tag = await p.addStyleTag({ content: ".tabbar { position: static !important; } .bob, .pop { animation: none !important; }" });
    await p.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
    await tag.evaluate((el) => (el as Element).remove());
  };
  for (const [path, name] of [["/app/money", "o-money"], ["/app/wall", "o-wall"], ["/app/deals", "o-deals"], ["/app/members", "o-members"], ["/app/audience", "o-audience"], ["/app/stats", "o-stats"], [`${h}/board/${id(14)}`, "o-board"], [`${h}/book/${id(8)}`, "o-booking"]] as const) await snap(page, path, name);
  for (const [path, name] of [[h, "f-page"], [`${h}/wall`, "f-wall"], [`${h}/ledger`, "f-ledger"], [receipt, "f-receipt"], [`${receipt}/invoice`, "f-invoice"], ["/app/deals", "f-deals"], ["/app/badges", "f-badges"], ["/app/feed", "f-feed"], [`${h}/post/${id(7)}`, "f-post-open"], [`${h}/club/${id(6)}`, "f-club-member"], [`/${fanHandle}/supports`, "f-supports"], [`/${fanHandle}/recap`, "f-recap"], ["/app/money", "f-money"]] as const) await snap(fan, path, name);

  // the narrowest width the accessibility rules ask a page to survive without scrolling sideways
  const nc = await browser.newContext({ viewport: { width: 320, height: 640 }, deviceScaleFactor: 2 });
  const narrow = await nc.newPage();
  for (const path of ["/", h, `${h}/pay?amount=300`, `${h}/wall`, `${h}/fund/${id(12)}`, `${h}/course/${id(13)}`, `${h}/book/${id(8)}`, `${h}/hire/${id(15)}`, "/discover", "/developers", "/limits", "/proof", receipt]) {
    await narrow.goto(path);
    await narrow.waitForLoadState("networkidle");
    const wide = await narrow.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect.soft(wide, `${path} at 320px: scrolls sideways`).toBeLessThanOrEqual(1);
  }
  await narrow.screenshot({ path: `${dir}/narrow-receipt.png`, fullPage: true });
  await nc.close();
  await fc.close();
});
