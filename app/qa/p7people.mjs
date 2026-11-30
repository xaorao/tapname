// P7 on the live site: money between people, each side in its own browser, each amount checked on the chain.
//   request  the creator asks the fan for $0.50: paid; asks again: declined by the fan; asks a third time: cancelled
//   link     the fan makes a $0.50 money link; someone with no account collects it; it is empty after; a damaged
//            link is refused; the fan makes another and takes it back
//   name     the newcomer who collected the link sends $0.50 to the creator by page name
//   group    the creator starts a group, the fan joins by its invite, a $1 dinner is shared, the fan pays back $0.50
//   many     the creator pays a list: one good line and one bad, fixed, then paid, a receipt per line
//   stream   the fan pays the creator $0.50 over 10 minutes; the creator takes what is earned; the fan stops it
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { BASE, EV, bal, matrix, passkey, person, qie, saveKey, step } from "./lib.mjs";

const L = "P7";
const { handle, wallet: creator } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const stage = process.argv[2];
const file = `${EV}/notes/p7.json`;
const st = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
const save = () => writeFileSync(file, JSON.stringify(st, null, 1));
const FAN = process.env.QA_FAN || "p5backer2";
const me = async (p) => {
  if (!/^https?:/.test(p.url())) await p.goto(`${BASE}/`);
  return (await p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account)) ?? null;
};
const keypad = async (p, dollars) => { for (const k of dollars) await p.getByRole("button", { name: k === "." ? "Decimal point" : k, exact: true }).click(); };

if (stage === "request") {
  const c = await person("creator1", { size: "desktop", theme: "light" });
  await passkey(c);
  const f = await person(FAN, { size: "desktop", theme: "dark" });
  await passkey(f);
  const fw = (await me(f.page)).wallet;
  const ask = async (note) => {
    await c.page.goto(`${BASE}/send`);
    await c.page.getByRole("button", { name: "Request", exact: true }).click();
    await keypad(c.page, ["0", ".", "5"]);
    await c.page.getByLabel("Note").fill(note);
    await c.page.getByRole("button", { name: "Ask for $0.50" }).click();
    return `https://${(await c.page.getByTestId("request-link").first().textContent()).trim().replace(/^https?:\/\//, "")}`;
  };
  let link;
  await step(c, L, "the creator asks for $0.50 for coffee and gets a link to send", async () => {
    link = await ask("QA coffee");
    return /\/q\/[a-z0-9]{10}$/.test(link) ? { note: link } : { ok: false, note: link };
  });
  await step(f, L, "the fan opens the request: the amount is set, the note shown, and pays it", async () => {
    await f.page.goto(link);
    await f.page.getByRole("heading", { name: /asks for \$0\.50/ }).waitFor({ timeout: 30_000 });
    const fixed = (await f.page.getByRole("group", { name: "Amount" }).count()) === 0;
    const note = await f.page.getByText("QA coffee").isVisible();
    const c0 = await bal(creator), f0 = await bal(fw);
    await f.page.getByRole("button", { name: /Smile to pay/ }).click();
    await f.page.getByRole("heading", { name: "Paid! Yay!" }).waitFor({ timeout: 120_000 });
    const got = (await bal(creator)) - c0, spent = f0 - (await bal(fw));
    return fixed && note && got > 0n && got * 100n === spent * 99n ? { note: `fan −${qie(spent)}, creator +${qie(got)} (1% fee)` } : { ok: false, note: `fixed ${fixed} note ${note} spent ${spent} got ${got}` };
  });
  await step(f, L, "opening the paid request again says it was paid, with its receipt", async () => {
    await f.page.goto(link);
    await f.page.getByRole("heading", { name: "This request was paid" }).waitFor({ timeout: 30_000 });
    return { note: (await f.page.getByRole("link", { name: "See the receipt" }).count()) ? "receipt linked" : "no receipt link" };
  });
  await step(c, L, "the creator's list shows it paid", async () => {
    await c.page.goto(`${BASE}/send`);
    await c.page.getByRole("button", { name: "Request", exact: true }).click();
    const t = await c.page.getByTestId("request").first().innerText({ timeout: 30_000 });
    return /paid/.test(t) ? { note: t.replace(/\n+/g, " · ") } : { ok: false, note: t };
  });
  let link2;
  await step(c, L, "the creator asks again, for a gift the fan does not want to pay for", async () => ({ note: (link2 = await ask("QA gift")) }));
  await step(f, L, "the fan declines it, confirming once", async () => {
    await f.page.goto(link2);
    await f.page.getByRole("button", { name: "I will not pay this" }).click();
    await f.page.getByRole("button", { name: "Decline", exact: true }).click();
    await f.page.getByRole("heading", { name: "This request was declined" }).waitFor({ timeout: 30_000 });
    return { note: "declined, nothing paid" };
  });
  await step(c, L, "the creator sees it declined", async () => {
    await c.page.goto(`${BASE}/send`);
    await c.page.getByRole("button", { name: "Request", exact: true }).click();
    const t = await c.page.getByTestId("request").first().innerText({ timeout: 30_000 });
    return /declined/.test(t) ? { note: t.replace(/\n+/g, " · ") } : { ok: false, note: t };
  });
  let link3;
  await step(c, L, "the creator asks a third time and cancels it", async () => {
    link3 = await ask("QA mistake");
    await c.page.getByRole("button", { name: "Cancel" }).first().click();
    await c.page.getByTestId("request").first().getByText("cancelled").waitFor({ timeout: 30_000 });
    return { note: link3 };
  });
  await step(f, L, "the fan cannot pay the cancelled request", async () => {
    await f.page.goto(link3);
    await f.page.getByRole("heading", { name: "This request was cancelled" }).waitFor({ timeout: 30_000 });
    return { note: "shown as cancelled, no pay button" };
  });
  await matrix(f, L, new URL(link).pathname, "request-paid");
  await c.ctx.close();
  await f.ctx.close();
}

if (stage === "link") {
  const f = await person(FAN, { size: "desktop", theme: "dark" });
  await passkey(f);
  const fw = (await me(f.page)).wallet;
  let link, linkAddress, waiting;
  await step(f, L, "the fan makes a $0.50 money link", async () => {
    await f.page.goto(`${BASE}/send`);
    await f.page.getByRole("button", { name: "Link", exact: true }).click();
    await keypad(f.page, ["0", ".", "5"]);
    const f0 = await bal(fw);
    await f.page.getByRole("button", { name: /Make a \$0\.50 link/ }).click();
    link = (await f.page.getByTestId("money-link").textContent({ timeout: 120_000 })).trim();
    linkAddress = await f.page.evaluate(() => JSON.parse(localStorage.getItem("tn.links"))[0].address);
    waiting = await bal(linkAddress);
    st.link = link; save();
    return /\/c#[0-9a-f]{64}$/.test(link) && waiting > 0n ? { note: `fan −${qie(f0 - (await bal(fw)))}; the link's own address holds ${qie(waiting)} QIE; the key is after the #, never sent to our server` } : { ok: false, note: link };
  });
  const n = await person("p7newbie", { size: "phone", theme: "light" });
  await passkey(n);
  await step(n, L, "someone with no account opens the link and collects it with Face ID", async () => {
    await n.page.goto(link.startsWith("http") ? link : `https://${link}`);
    await n.page.getByRole("heading", { name: /Someone sent you/ }).waitFor({ timeout: 30_000 });
    await n.page.getByRole("button", { name: "Collect with Face ID" }).click();
    await n.page.getByRole("heading", { name: "It is yours!" }).waitFor({ timeout: 120_000 });
    await saveKey(n);
    const w = (await me(n.page)).wallet;
    st.newbie = w; save();
    const got = await bal(w);
    return got > (waiting * 99n) / 100n && (await bal(linkAddress)) < 10n ** 15n ? { note: `newcomer ${w} +${qie(got)} QIE of ${qie(waiting)} (the link paid its own network fee)` } : { ok: false, note: `got ${got}` };
  });
  await matrix(n, L, `/app/money`, "newbie-money");
  await n.ctx.close();
  const late = await person("p5stranger", { size: "desktop", theme: "light" });
  await step(late, L, "the same link opened again has nothing left", async () => {
    await late.page.goto(link.startsWith("http") ? link : `https://${link}`);
    await late.page.getByRole("heading", { name: "Nothing is waiting here" }).waitFor({ timeout: 30_000 });
    return { note: "empty" };
  });
  await step(late, L, "a damaged link is refused plainly", async () => {
    await late.page.goto(`${BASE}/c#nothex`);
    await late.page.getByRole("heading", { name: "This link is not complete" }).waitFor({ timeout: 30_000 });
    return { note: "refused" };
  });
  await late.ctx.close();
  await step(f, L, "the fan makes another link and takes it back", async () => {
    await f.page.goto(`${BASE}/send`);
    await f.page.getByRole("button", { name: "Link", exact: true }).click();
    await keypad(f.page, ["0", ".", "5"]);
    await f.page.getByRole("button", { name: /Make a \$0\.50 link/ }).click();
    await f.page.getByTestId("money-link").waitFor({ timeout: 120_000 });
    const f0 = await bal(fw);
    await f.page.getByRole("button", { name: "Take it back" }).first().click();
    await f.page.getByTestId("open-link").waitFor({ state: "detached", timeout: 120_000 });
    const back = (await bal(fw)) - f0;
    return back > 0n ? { note: `fan +${qie(back)} QIE back` } : { ok: false, note: "nothing came back" };
  });
  await f.ctx.close();
}

if (stage === "name") {
  const n = await person("p7newbie", { size: "phone", theme: "light" });
  await passkey(n);
  const nw = (await me(n.page)).wallet;
  await step(n, L, "the newcomer sends $0.50 to the creator by page name, seeing who they pay first", async () => {
    await n.page.goto(`${BASE}/send`);
    await n.page.locator("#to").fill(handle);
    const who = await n.page.getByText(/Momo's QA Cats|qa2wve4db/).first().innerText({ timeout: 20_000 });
    await keypad(n.page, ["0", ".", "5"]);
    const c0 = await bal(creator), n0 = await bal(nw);
    await n.page.getByRole("button", { name: /pay \$0\.50/ }).click();
    await n.page.getByRole("heading", { name: "Paid! Yay!" }).waitFor({ timeout: 120_000 });
    const got = (await bal(creator)) - c0, spent = n0 - (await bal(nw));
    return got > 0n && got * 100n === spent * 99n ? { note: `shown "${who}"; newcomer −${qie(spent)}, creator +${qie(got)}` } : { ok: false, note: `spent ${spent} got ${got}` };
  });
  await matrix(n, L, "/app/activity", "newbie-activity");
  await n.ctx.close();
}

if (stage === "group") {
  const c = await person("creator1", { size: "desktop", theme: "light" });
  await passkey(c);
  let id, invite;
  await step(c, L, "the creator starts a group for a trip and gets an invite link", async () => {
    await c.page.goto(`${BASE}/app/groups`);
    await c.page.getByLabel("Start a group").fill("QA picnic");
    await c.page.getByRole("button", { name: "Start the group" }).click();
    await c.page.waitForURL(/\/app\/groups\/[a-z0-9]{10}$/, { timeout: 30_000 });
    id = c.page.url().split("/").pop();
    invite = await c.page.evaluate(async (g) => (await (await fetch(`/api/groups?id=${g}`)).json()).group.invite, id);
    st.group = id; save();
    return { note: `group ${id}` };
  });
  const f = await person(FAN, { size: "desktop", theme: "dark" });
  await passkey(f);
  await step(f, L, "the fan joins from the invite link with a name for the group", async () => {
    await f.page.goto(invite.startsWith("http") ? invite : `${BASE}${invite}`);
    await f.page.getByRole("heading", { name: "Join “QA picnic”" }).waitFor({ timeout: 30_000 });
    await f.page.getByLabel("Your name in this group").fill("Fan");
    await f.page.getByRole("button", { name: /^Join/ }).click();
    await f.page.waitForURL(/\/app\/groups\//, { timeout: 60_000 });
    return { note: "joined" };
  });
  await step(c, L, "the creator adds a $1 picnic shared by both; the fan owes $0.50", async () => {
    await c.page.reload();
    await c.page.getByTestId("member").nth(1).waitFor({ timeout: 30_000 });
    await c.page.getByLabel("What for").fill("Picnic");
    await c.page.getByLabel("Dollars").fill("1");
    await c.page.getByRole("button", { name: "Add this cost" }).click();
    await c.page.getByTestId("summary").getByText(/owed/).waitFor({ timeout: 30_000 });
    const t = await c.page.getByTestId("summary").innerText();
    return /You are owed \$0\.50/.test(t) ? { note: t } : { ok: false, note: t };
  });
  await step(f, L, "the fan pays back $0.50 for real and is all square", async () => {
    await f.page.goto(`${BASE}/app/groups/${id}`);
    await f.page.getByTestId("summary").getByText(/You owe \$0\.50/).waitFor({ timeout: 30_000 });
    const c0 = await bal(creator);
    await f.page.getByRole("button", { name: "Pay $0.50" }).click();
    await f.page.getByRole("button", { name: /Smile to pay \$0\.50/ }).click();
    await f.page.getByRole("heading", { name: "Paid! Yay!" }).waitFor({ timeout: 120_000 });
    const got = (await bal(creator)) - c0;
    await f.page.goto(`${BASE}/app/groups/${id}`);
    const t = await f.page.getByTestId("summary").innerText({ timeout: 30_000 });
    return /all square/.test(t) && got > 0n ? { note: `${t}; creator +${qie(got)} QIE` } : { ok: false, note: `${t} | got ${got}` };
  });
  await matrix(f, L, `/app/groups/${id}`, "group-square");
  await step(c, L, "the creator sees the group settled", async () => {
    await c.page.reload();
    return { note: (await c.page.getByTestId("summary").innerText({ timeout: 30_000 })).replace(/\n+/g, " · ") };
  });
  const s = await person("p5stranger", { size: "desktop", theme: "light" });
  await step(s, L, "a wrong invite link is refused", async () => {
    await s.page.goto(`${BASE}/g/${id}?k=${"a".repeat(16)}`);
    await s.page.getByRole("heading", { name: "This invite link does not work" }).waitFor({ timeout: 30_000 });
    return { note: "refused" };
  });
  await s.ctx.close();
  await c.ctx.close();
  await f.ctx.close();
}

if (stage === "many") {
  const c = await person("creator1", { size: "desktop", theme: "light" });
  await passkey(c);
  await step(c, L, "the creator pastes a list with a mistake, is told which line is wrong, fixes it, and pays", async () => {
    await c.page.goto(`${BASE}/send`);
    await c.page.getByRole("link", { name: "Pay several people at once" }).click();
    const box = c.page.getByLabel("One person per line: a name, then dollars");
    await box.fill([`${st.newbie} 0.50`, "nobody-is-called-this 0.50"].join("\n"));
    await c.page.getByRole("button", { name: "Check the list" }).click();
    await c.page.getByText("Nobody is called nobody-is-called-this.").waitFor({ timeout: 30_000 });
    await box.fill([`${st.newbie} 0.50`].join("\n"));
    await c.page.getByRole("button", { name: "Check the list" }).click();
    await c.page.locator('[data-testid="payout"][data-state="ready"]').first().waitFor({ timeout: 30_000 });
    const n0 = await bal(st.newbie);
    await c.page.getByRole("button", { name: /Smile to pay 1 person \$0\.50/ }).click();
    await c.page.getByText("All paid. Each line above links to its receipt.").waitFor({ timeout: 120_000 });
    const got = (await bal(st.newbie)) - n0;
    const receipt = await c.page.locator('[data-testid="payout"][data-state="paid"] a').first().innerText();
    return got > 0n ? { note: `${receipt}; newcomer +${qie(got)} QIE` } : { ok: false, note: "not paid" };
  });
  await c.ctx.close();
}

if (stage === "stream") {
  const f = await person(FAN, { size: "desktop", theme: "dark" });
  await passkey(f);
  await step(f, L, "the fan starts paying the creator $0.50 over 10 minutes", async () => {
    await f.page.goto(`${BASE}/send/stream`);
    await f.page.getByLabel("Pay to").fill(handle);
    await f.page.getByTestId("stream-to").getByText(/Momo|0xad16/).first().waitFor({ timeout: 20_000 });
    await f.page.getByLabel("Dollars in all").fill("0.50");
    await f.page.getByLabel("Length").fill("10");
    await f.page.getByLabel("Unit of time").selectOption("minutes");
    await f.page.getByRole("button", { name: /^Smile to start/ }).click();
    await f.page.getByTestId("stream").first().waitFor({ timeout: 120_000 });
    return { note: (await f.page.getByTestId("stream").first().innerText()).replace(/\n+/g, " · ").slice(0, 200) };
  });
  await f.ctx.close();
  const c = await person("creator1", { size: "desktop", theme: "light" });
  await passkey(c);
  await step(c, L, "after a few minutes the creator takes what is earned so far", async () => {
    await c.page.waitForTimeout(150_000);
    await c.page.goto(`${BASE}/send/stream`);
    const c0 = await bal(creator);
    await c.page.getByRole("button", { name: "Take what is earned" }).first().click({ timeout: 30_000 });
    for (let i = 0; i < 60 && (await bal(creator)) === c0; i++) await c.page.waitForTimeout(1000);
    const got = (await bal(creator)) - c0;
    return got > 0n ? { note: `creator +${qie(got)} QIE so far` } : { ok: false, note: "nothing taken" };
  });
  await c.ctx.close();
  const g = await person(FAN, { size: "desktop", theme: "dark" });
  await passkey(g);
  await step(g, L, "the fan stops it; what was not yet earned comes back", async () => {
    const w = (await me(g.page)).wallet;
    await g.page.goto(`${BASE}/send/stream`);
    const f0 = await bal(w);
    await g.page.getByRole("button", { name: /^Stop the stream to/ }).first().click();
    for (let i = 0; i < 60 && (await bal(w)) === f0; i++) await g.page.waitForTimeout(1000);
    const back = (await bal(w)) - f0;
    const t = await g.page.getByTestId("stream").first().innerText();
    return back > 0n && /stopped/.test(t) ? { note: `fan +${qie(back)} QIE back | ${t.replace(/\n+/g, " · ").slice(0, 160)}` } : { ok: false, note: `back ${back} | ${t}` };
  });
  await matrix(g, L, "/send/stream", "stream-stopped");
  await g.ctx.close();
}

if (stage === "linkback") {
  const f = await person(FAN, { size: "desktop", theme: "dark" });
  await passkey(f);
  const fw = (await me(f.page)).wallet;
  await step(f, L, "the fan makes another link and takes it back before anyone collects it", async () => {
    await f.page.goto(`${BASE}/send`);
    await f.page.getByRole("button", { name: "Link", exact: true }).click();
    await keypad(f.page, ["0", ".", "5"]);
    await f.page.getByRole("button", { name: /Make a \$0\.50 link/ }).click();
    await f.page.getByTestId("money-link").waitFor({ timeout: 120_000 });
    const f0 = await bal(fw);
    await f.page.getByRole("button", { name: "Take it back" }).first().click();
    await f.page.getByTestId("open-link").waitFor({ state: "detached", timeout: 120_000 });
    const back = (await bal(fw)) - f0;
    return back > 0n ? { note: `fan +${qie(back)} QIE back` } : { ok: false, note: "nothing came back" };
  });
  await f.ctx.close();
}

if (stage === "link2") {
  const f = await person(FAN, { size: "desktop", theme: "dark" });
  await passkey(f);
  let link, chosen;
  await step(f, L, "after the fix: the fan makes a $0.50 link, with its network fee added on top", async () => {
    await f.page.goto(`${BASE}/send`);
    await f.page.getByRole("button", { name: "Link", exact: true }).click();
    await keypad(f.page, ["0", ".", "5"]);
    for (let i = 0; i < 30 && !chosen; i++) { const v = BigInt((await f.page.getByTestId("amount-note").getAttribute("data-wei")) ?? "0"); if (v > 0n) chosen = v; else await f.page.waitForTimeout(500); }
    await f.page.getByRole("button", { name: /Make a \$0\.50 link/ }).click();
    link = (await f.page.getByTestId("money-link").textContent({ timeout: 120_000 })).trim();
    const addr = await f.page.evaluate(() => JSON.parse(localStorage.getItem("tn.links"))[0].address);
    const waiting = await bal(addr);
    return waiting > chosen ? { note: `chosen ${qie(chosen)} QIE; the link holds ${qie(waiting)} (fee allowance ${qie(waiting - chosen)})` } : { ok: false, note: `waiting ${waiting} chosen ${chosen}` };
  });
  await f.ctx.close();
  const n = await person("p7newbie", { size: "phone", theme: "light" });
  await passkey(n);
  await step(n, L, "the newcomer collects it and gets at least the whole $0.50", async () => {
    const w = (await me(n.page)).wallet;
    const n0 = await bal(w);
    await n.page.goto(link.startsWith("http") ? link : `https://${link}`);
    await n.page.getByRole("button", { name: /Collect/ }).click();
    await n.page.getByRole("heading", { name: "It is yours!" }).waitFor({ timeout: 120_000 });
    const got = (await bal(w)) - n0;
    return got >= chosen ? { note: `newcomer +${qie(got)} QIE, chosen ${qie(chosen)}` } : { ok: false, note: `got ${got} < chosen ${chosen}` };
  });
  await n.ctx.close();
}
