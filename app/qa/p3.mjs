// P3: the creator builds their page on the live site as a person would, and a stranger sees each change.
import { chromium, devices } from "@playwright/test";
import { readFileSync } from "node:fs";
import { BASE, EV, matrix, passkey, person, snap, step } from "./lib.mjs";

const L = "P3";
const { handle } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const c = await person("creator1", { size: "desktop", theme: "light" });
await passkey(c);
const p = c.page;

// a stranger's browser, to see the public page as it is now
const sb = await chromium.launch({ headless: true });
const sctx = await sb.newContext({ ...devices["Pixel 7"] });
const stranger = await sctx.newPage();
const publicText = async () => {
  await stranger.goto(`${BASE}/${handle}`);
  await stranger.waitForLoadState("networkidle").catch(() => {});
  return stranger.locator("main, body").first().innerText();
};
const saved = async () => {
  const s = p.getByTestId("save-status");
  // the status flips to "Saving…" as soon as the screen re-renders; wait for that first so an old "Saved" is not read
  for (let i = 0; i < 10 && (await s.innerText().catch(() => "")).trim() === "Saved"; i++) await p.waitForTimeout(150);
  for (let i = 0; i < 60; i++) {
    const t = (await s.innerText().catch(() => "")).trim();
    if (t === "Saved") return true;
    if (/^Not saved/.test(t)) return false;
    await p.waitForTimeout(300);
  }
  return false;
};
const open = async (title) => {
  await p.getByRole("button", { name: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).first().click();
  await p.waitForTimeout(400);
};

await p.goto(`${BASE}/app`);
await p.getByTestId("save-status").waitFor({ timeout: 60_000 });

await step(c, L, "the header: a display name with an emoji, and a line about the page", async () => {
  const name = p.getByLabel("Your name");
  await name.fill("");
  await name.pressSequentially("Momo's QA Cats 🐱", { delay: 30 });
  const bio = p.getByLabel("A line about you");
  await bio.fill("");
  await bio.pressSequentially("Sketches of sleepy cats, drawn every morning. Tips buy pencils.", { delay: 10 });
  if (!(await saved())) return { ok: false, note: await p.getByTestId("save-status").innerText() };
  const pub = await publicText();
  return pub.includes("Momo's QA Cats 🐱") && pub.includes("Tips buy pencils") ? { note: "saved; the stranger sees both" } : { ok: false, note: "the stranger does not see the new header" };
});

await step(c, L, "the header refuses more than it can hold", async () => {
  const bio = p.getByLabel("A line about you");
  await bio.fill("x".repeat(400));
  const len = (await bio.inputValue()).length;
  await bio.fill("Sketches of sleepy cats, drawn every morning. Tips buy pencils.");
  await saved();
  return len <= 160 ? { note: `the box stops at ${len} characters` } : { ok: false, note: `the box took ${len} characters` };
});

await step(c, L, "a new link starts empty and the page still saves", async () => {
  await p.getByRole("button", { name: "Add a block" }).click();
  await p.getByRole("button", { name: /^Link/ }).first().click();
  const ok = await saved();
  return ok ? { note: "Saved, with the link still being written" } : { ok: false, note: await p.getByTestId("save-status").innerText() };
});

await step(c, L, "a wrong web address is refused in plain words", async () => {
  const addr = p.getByLabel("Web address");
  await addr.fill("");
  await addr.pressSequentially("shop dot example", { delay: 20 });
  await p.waitForTimeout(1500);
  const t = await p.getByTestId("save-status").innerText();
  return /does not look like a web address/.test(t) ? { note: t } : { ok: false, note: t };
});

await step(c, L, "a real web address is saved and the stranger can open it", async () => {
  const addr = p.getByLabel("Web address");
  await addr.fill("");
  await addr.pressSequentially("https://example.com/sticker-shop", { delay: 15 });
  const title = p.getByLabel("Title").last();
  await title.fill("");
  await title.pressSequentially("My sticker shop ✨", { delay: 20 });
  if (!(await saved())) return { ok: false, note: await p.getByTestId("save-status").innerText() };
  await publicText();
  const href = await stranger.getByRole("link", { name: /My sticker shop/ }).getAttribute("href");
  return href === "https://example.com/sticker-shop" ? { note: `link opens ${href}` } : { ok: false, note: `href ${href}` };
});

await step(c, L, "an empty title is refused, and the reason is plain", async () => {
  await open("Hello");
  const title = p.getByLabel("Title").last();
  await title.fill("");
  await p.waitForTimeout(1500);
  const t = await p.getByTestId("save-status").innerText();
  await title.pressSequentially("Hello from the cats", { delay: 20 });
  await saved();
  return /^Not saved/.test(t) && !/String must contain|Too small|Invalid|expected|>=/.test(t) ? { note: t } : { ok: false, note: `status read "${t}"` };
});

await step(c, L, "moving a block up changes the order the stranger sees", async () => {
  const before = await publicText();
  await p.getByRole("button", { name: "Move Hello from the cats up" }).click();
  await saved();
  const after = await publicText();
  const i = (t) => t.indexOf("Hello from the cats");
  return i(after) < i(before) || i(before) < 0 ? { note: "the note moved up on the public page" } : { ok: false, note: `position ${i(before)} → ${i(after)}` };
});

await step(c, L, "hiding a block takes it off the public page, showing brings it back", async () => {
  const sw = p.getByRole("switch", { name: "Show New drawing tablet" });
  await sw.click();
  await saved();
  const hidden = !(await publicText()).includes("New drawing tablet");
  await sw.click();
  await saved();
  const back = (await publicText()).includes("New drawing tablet");
  return hidden && back ? { note: "hidden, then shown again" } : { ok: false, note: `hidden: ${hidden}; back: ${back}` };
});

await step(c, L, "deleting the extra treat jar", async () => {
  const jars = await p.getByRole("button", { name: /^Send me a treat/ }).count();
  if (jars < 2) return { note: "only one treat jar: nothing to delete" };
  await p.getByRole("button", { name: /^Send me a treat/ }).nth(1).click();
  await p.getByRole("button", { name: "Delete this block" }).click();
  await saved();
  const now = await p.getByRole("button", { name: /^Send me a treat/ }).count();
  return now === jars - 1 ? { note: `${jars} → ${now} treat jars` } : { ok: false, note: `${jars} → ${now}` };
});

await step(c, L, "a booking gets a time, so it can be booked", async () => {
  await open("Book a session with me");
  const when = new Date(Date.now() + 5 * 86_400_000);
  when.setMinutes(0, 0, 0);
  const local = `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, "0")}-${String(when.getDate()).padStart(2, "0")}T${String(when.getHours()).padStart(2, "0")}:00`;
  await p.getByLabel("A time you offer").fill(local);
  await p.getByRole("button", { name: "Add time" }).click();
  await saved();
  const gone = (await p.getByText("No times yet.").count()) === 0;
  return gone ? { note: `time ${local} offered` } : { ok: false, note: "still no times" };
});

await step(c, L, "an event gets a place and a city", async () => {
  await open("My event");
  await p.getByLabel(/^Where/).fill("Cat cafe Mocha, 2nd floor");
  await p.getByLabel(/^City/).fill("Bengaluru");
  if (!(await saved())) return { ok: false, note: await p.getByTestId("save-status").innerText() };
  const pub = await publicText();
  return pub.includes("My event") ? { note: "saved; the event is on the public page" } : { ok: false, note: "event missing on the public page" };
});

await step(c, L, "a course lesson's words are saved apart from the page", async () => {
  await open("My course");
  const words = p.getByPlaceholder("The lesson itself").first();
  await words.fill("Draw a circle. Add two triangles for ears. Close the eyes into soft curves.");
  await p.getByRole("button", { name: /^Save lesson 1/ }).click();
  await p.waitForTimeout(2000);
  const t = await p.locator("body").innerText();
  return /Saved|saved/.test(t) ? { note: "lesson saved" } : { ok: false, note: "no saved message" };
});

await step(c, L, "a product gets its file, so it can be sold", async () => {
  await open("My sticker pack");
  await p.locator("input[type=file]").setInputFiles({ name: "sleepy-cats.txt", mimeType: "text/plain", buffer: Buffer.from("QA sticker pack: 24 sleepy cats\n".repeat(20)) });
  await p.getByText("Saved. Buyers get this the moment they pay.").waitFor({ timeout: 60_000 });
  return { note: "file attached; the product can be bought" };
});

await step(c, L, "a post for members only", async () => {
  await open("A new post");
  await p.getByLabel("Preview, shown to everyone").fill("This week: three sleepy cats and one very awake one.");
  await p.getByLabel("The rest of the post").fill("MEMBERS-ONLY: the awake one is called Pickle.");
  const sel = p.getByLabel("Who can read the rest");
  const opts = await sel.locator("option").allInnerTexts();
  const member = opts.find((o) => /Friend|member/i.test(o) && !/Supporters/.test(o)) ?? opts[1];
  await sel.selectOption({ label: member });
  await p.getByRole("button", { name: "Save post" }).click();
  await saved();
  const pub = await publicText();
  return pub.includes("three sleepy cats") && !pub.includes("MEMBERS-ONLY") ? { note: `audience "${member}"; the stranger sees the preview, not the rest` } : { ok: false, note: "public page shows the members' part, or no preview" };
});

for (const [theme, label] of [["matcha", "Matcha"], ["fuji", "Fuji"], ["soda", "Soda"], ["ichigo", "Ichigo"]]) {
  await step(c, L, `the ${theme} look`, async () => {
    await p.goto(`${BASE}/app/look`);
    await p.locator(`[role=radio][data-theme=${theme}]`).click();
    const wear = p.getByRole("button", { name: /Wear this look|Wearing this look/ });
    if (await wear.isEnabled()) await wear.click();
    await p.getByText(/Your page is wearing it now|Wearing this look/).first().waitFor({ timeout: 30_000 });
    await stranger.goto(`${BASE}/${handle}`);
    const t = await stranger.locator("[data-theme]").first().getAttribute("data-theme");
    await stranger.screenshot({ path: `${EV}/screenshots/${L}/look-${theme}-phone.png`, fullPage: true });
    return t === theme ? { note: `the stranger's page wears ${label}` } : { ok: false, note: `page wears ${t}` };
  }, { label: `look-${theme}` });
}

await step(c, L, "an edit made just before leaving is kept", async () => {
  await p.goto(`${BASE}/app`);
  await p.getByTestId("save-status").waitFor();
  const bio = p.getByLabel("A line about you");
  await bio.fill("Sketches of sleepy cats, drawn every morning. Tips buy pencils and tea.");
  await p.goto(`${BASE}/app/money`);
  const pub = await publicText();
  return pub.includes("Tips buy pencils and tea") ? { note: "kept" } : { ok: false, note: "the last edit was lost" };
});

await matrix(c, L, `/${handle}`, "public-page");
await matrix(c, L, "/app", "builder-full");
await matrix(c, L, "/app/look", "look");
await snap(c, L, "builder-end");
await sb.close();
await c.ctx.close();
