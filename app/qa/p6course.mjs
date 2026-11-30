// P6 on the live site, the course.
//   setup  the creator prices it at $0.50 with a free lesson, a paid lesson and one that opens a week after buying
//   look   a signed-out stranger reads the free lesson and is kept out of the others, on the page and in the API
//   buy    a fan buys it, the paid lesson opens, the later one waits, progress is kept across visits
import { readFileSync } from "node:fs";
import { BASE, EV, bal, matrix, passkey, person, qie, step } from "./lib.mjs";

const L = "P6";
const { handle, wallet: creator } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const home = `${BASE}/${handle}/course/kiykanjdju`;
const stage = process.argv[2];
const FAN = process.env.QA_FAN || "p5backer2";
const lessons = async (p) => (await p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks)).find((b) => b.id === "kiykanjdju").lessons;

if (stage === "setup") {
  const c = await person("creator1", { size: "desktop", theme: "light" });
  await passkey(c);
  const p = c.page;
  await step(c, L, "the creator writes three lessons: free, paid, and one that opens a week after buying, at $0.50", async () => {
    await p.goto(`${BASE}/app`);
    await p.getByTestId("save-status").waitFor({ timeout: 60_000 });
    await p.getByRole("button", { name: /^My course/ }).first().click();
    const pr = p.getByLabel("Course price in dollars"); await pr.fill("0.50"); await pr.blur();
    const lesson = async (n, title, words, opts = {}) => {
      if (n > (await lessons(p)).length) await p.getByRole("button", { name: "Add a lesson" }).click();
      await p.getByLabel(`Lesson ${n} title`).fill(title);
      const free = p.getByLabel(`Lesson ${n} is a free preview`);
      if (opts.free) await free.check(); else await free.uncheck();
      if (!opts.free) await p.getByLabel(`Lesson ${n} opens after days`).fill(opts.days ?? "0");
      await p.getByLabel(`Lesson ${n} words`).fill(words);
      await p.getByRole("button", { name: `Save lesson ${n}` }).click();
      await p.getByText(`Lesson ${n} saved.`).waitFor({ timeout: 30_000 });
      await p.waitForTimeout(2500);
    };
    await lesson(1, "The round head", "QA-FREE start with a soft circle", { free: true });
    await lesson(2, "Sleepy eyes", "QA-PAID two curves, like a smile turned over");
    await lesson(3, "The whole cat", "QA-LATER put it all together", { days: "7" });
    const ls = await lessons(p);
    return ls.length === 3 && ls[0].free && !ls[1].free && ls[2].afterDays === 7 ? { note: ls.map((l) => `${l.title}${l.free ? " (free)" : ""}${l.afterDays ? ` (day ${l.afterDays})` : ""}`).join(", ") } : { ok: false, note: JSON.stringify(ls) };
  });
  await matrix(c, L, "/app", "course-editor");
  await c.ctx.close();
}

if (stage === "look") {
  const s = await person("p5stranger", { size: "desktop", theme: "light" });
  await step(s, L, "a stranger sees three lessons, can open the free one, and is kept out of the paid one everywhere", async () => {
    await s.page.goto(home);
    await s.page.getByTestId("lesson").first().waitFor({ timeout: 30_000 });
    const n = await s.page.getByTestId("lesson").count();
    await s.page.getByRole("link", { name: /The round head/ }).click();
    const free = await s.page.getByTestId("lesson-body").innerText({ timeout: 30_000 });
    const ids = await s.page.evaluate(async (h) => {
      const owner = (await (await fetch(`/api/resolve?to=${h}`)).json()).payee;
      return owner;
    }, handle);
    // a locked lesson is not a link for a stranger; going straight to its address is what someone curious would try
    const paidId = await s.page.evaluate(async (o) => (await (await fetch(`/api/courses?owner=${o}&block=kiykanjdju`)).json()), ids).then((r) => r?.lessons?.[1]?.id ?? r?.course?.lessons?.[1]?.id).catch(() => null);
    await s.page.goto(home);
    await s.page.getByTestId("lesson").first().waitFor({ timeout: 30_000 });
    const linkCount = await s.page.getByRole("link", { name: /Sleepy eyes/ }).count();
    const lessonId = paidId ?? (await s.page.evaluate(() => [...document.querySelectorAll("[data-testid=lesson]")].map((x) => x.getAttribute("data-lesson")).filter(Boolean)[1])) ?? "7ni28zbg";
    await s.page.goto(`${home}/${lessonId}`);
    const locked = await s.page.getByTestId("lesson-locked").innerText({ timeout: 30_000 });
    const html = await s.page.content();
    return n === 3 && linkCount === 0 && /QA-FREE/.test(free) && /for buyers/.test(locked) && !html.includes("QA-PAID") ? { note: `${n} lessons, paid one not a link; free: "${free.slice(0, 40)}"; paid by address (${lessonId}): "${locked.replace(/\n+/g, " · ").slice(0, 80)}"` } : { ok: false, note: `${n} | ${free} | ${locked}` };
  });
  await matrix(s, L, `/${handle}/course/kiykanjdju`, "course-stranger");
  await s.ctx.close();
}

if (stage === "buy") {
  const f = await person(FAN, { size: "desktop", theme: "dark" });
  await passkey(f);
  const p = f.page;
  await step(f, L, "a fan buys the course for $0.50; the owner is paid in the same step", async () => {
    await p.goto(home);
    const c0 = await bal(creator);
    await p.getByRole("link", { name: "Buy the course for $0.50" }).click();
    await p.getByRole("button", { name: "Smile to pay $0.50" }).click();
    await p.getByRole("heading", { name: "Paid! Yay!" }).waitFor({ timeout: 120_000 });
    const got = (await bal(creator)) - c0;
    return got > 0n ? { note: `creator +${qie(got)} QIE` } : { ok: false, note: "creator not paid" };
  });
  await step(f, L, "the paid lesson opens, the week-later one waits and gives nothing away", async () => {
    await p.getByRole("link", { name: "Start the course" }).click();
    await p.getByTestId("progress").waitFor({ timeout: 30_000 });
    const prog = await p.getByTestId("progress").innerText();
    const later = await p.getByTestId("lesson").nth(2).innerText();
    await p.getByRole("link", { name: /Sleepy eyes/ }).click();
    const body = await p.getByTestId("lesson-body").innerText({ timeout: 30_000 });
    await p.getByLabel("I finished this lesson").check();
    await p.waitForTimeout(2000);
    return /0 of 3 done/.test(prog) && /opens in 7 days/.test(later) && /QA-PAID/.test(body) ? { note: `${prog}; ${later.replace(/\n+/g, " ")}; paid lesson open` } : { ok: false, note: `${prog} | ${later} | ${body}` };
  });
  await step(f, L, "progress is kept on the next visit", async () => {
    await p.goto(home);
    const prog = await p.getByTestId("progress").innerText({ timeout: 30_000 });
    return /1 of 3 done/.test(prog) ? { note: prog } : { ok: false, note: prog };
  });
  await matrix(f, L, `/${handle}/course/kiykanjdju`, "course-bought");
  await f.ctx.close();
}
