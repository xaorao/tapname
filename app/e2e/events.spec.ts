import { addPasskeyDevice, expect, sendQie, test, uniqueHandle } from "./helpers";

/**
 * Events: a free one with a single place and a paid one. Tickets are checked at the door by their code:
 * a real ticket gets in once, a forged one never, and a ticket for someone else's event is refused.
 */
test("free and paid tickets, a full event, and check-in at the door", async ({ page, context, browser, problems, expected, shot }, info) => {
  void problems;
  expected.push(/status of 40[39]/);
  test.setTimeout(300_000);
  const mk = async () => {
    const c = await browser.newContext({ ...info.project.use });
    const p = await c.newPage();
    await addPasskeyDevice(c, p);
    return { c, p };
  };
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("meet");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });

  // a free meetup with one place
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Event/ }).click();
  await page.getByLabel("Title").fill("Tiny meetup");
  await page.getByLabel("Where (a place, or a link for an online event)").fill("Cat cafe, Shibuya");
  await page.getByLabel("Most guests").fill("1");
  // a paid workshop
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Event/ }).click();
  await page.getByLabel("Title").fill("Sticker workshop");
  await page.getByLabel("Ticket price in dollars").fill("5");
  await page.getByLabel("Ticket price in dollars").blur();
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  await shot("110-event-editor");
  const ids = (await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks.map((b: { id: string; title: string }) => [b.title, b.id]))) as [string, string][];
  const id = (t: string) => ids.find(([title]) => title === t)![1];
  const meetup = `/${handle}/e/${id("Tiny meetup")}`;
  const workshop = `/${handle}/e/${id("Sticker workshop")}`;

  // guest A takes the only free place, with no money and a brand-new account
  const a = await mk();
  await a.p.goto(meetup);
  await expect(a.p.getByTestId("going")).toHaveText("Nobody yet. Be the first.");
  await a.p.screenshot({ path: `e2e/shots/${info.project.name}/111-event.png`, fullPage: true });
  await a.p.getByRole("button", { name: "I am going (free)" }).click();
  await expect(a.p.getByTestId("ticket")).toContainText("You are going!", { timeout: 30_000 });
  await expect(a.p.getByRole("img", { name: /Your ticket code/ })).toBeVisible();
  await a.p.screenshot({ path: `e2e/shots/${info.project.name}/112-ticket.png`, fullPage: true });
  const codeA = await a.p.evaluate(async (u) => {
    const [, h, , b] = u.split("/");
    const owner = (await (await fetch(`/api/resolve?to=${h}`)).json()).payee;
    return (await (await fetch(`/api/events?owner=${owner}&block=${b}`)).json()).ticket as string;
  }, meetup);
  expect(codeA.split(".")).toHaveLength(4);

  // guest B finds it full
  const b = await mk();
  await b.p.goto(meetup);
  await expect(b.p.getByText("This event is full.")).toBeVisible();
  await expect(b.p.getByRole("button", { name: /I am going/ })).toHaveCount(0);

  // B buys a ticket to the paid workshop instead
  await b.p.goto(workshop);
  await b.p.getByRole("link", { name: "Get a ticket for $5" }).click();
  await expect(b.p.getByRole("heading", { name: "Ticket: Sticker workshop" })).toBeVisible();
  await b.p.getByRole("button", { name: /Smile to pay \$5\.00/ }).click();
  await expect(b.p).toHaveURL(/\/add-money/);
  await sendQie((await b.p.getByTestId("address").textContent())!.trim() as `0x${string}`, "200");
  await expect(b.p.getByTestId("pocket")).toContainText("The money arrived", { timeout: 20_000 });
  await b.p.getByRole("link", { name: "Back to pay" }).click();
  await b.p.getByRole("button", { name: /Smile to pay \$5\.00/ }).click();
  await expect(b.p.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await b.p.getByRole("link", { name: "See your ticket" }).click();
  await expect(b.p.getByTestId("ticket")).toContainText("You are going!");
  // a free event cannot be reached through the pay screen, and a ticket is not handed out without paying
  await a.p.goto(workshop);
  await expect(a.p.getByTestId("ticket")).toHaveCount(0);

  // ── at the door ──
  await page.goto(meetup);
  await expect(page.getByTestId("guest")).toHaveCount(1);
  await expect(page.getByTestId("guest")).toContainText("coming");
  await page.getByRole("link", { name: "Check guests in" }).click();
  // a forged code: a real one with its signature changed
  await page.getByLabel("Ticket or reward code").fill(codeA.slice(0, -3) + "AAA");
  await page.getByRole("button", { name: "Check this code" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("not genuine");
  // the real one
  await page.getByLabel("Ticket or reward code").fill(codeA);
  await page.getByRole("button", { name: "Check this code" }).click();
  await expect(page.getByTestId("checkin-result")).toContainText("Let them in");
  await shot("113-checkin");
  // the same ticket again
  await page.getByLabel("Ticket or reward code").fill(codeA);
  await page.getByRole("button", { name: "Check this code" }).click();
  await expect(page.getByTestId("checkin-result")).toContainText("Already used");
  await page.goto(meetup);
  await expect(page.getByTestId("guest")).toContainText("arrived");

  // another organiser cannot use this ticket at their own door
  const other = await mk();
  await other.p.goto(`/start?name=${uniqueHandle("rival")}`);
  await other.p.getByRole("button", { name: "Claim it with Face ID" }).click();
  await other.p.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(other.p).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  await other.p.goto("/app/checkin");
  await other.p.getByLabel("Ticket or reward code").fill(codeA);
  await other.p.getByRole("button", { name: "Check this code" }).click();
  await expect(other.p.locator("p[role=alert]")).toContainText("someone else's event");

  // A gives up the place, and B can take it
  await a.p.goto(meetup);
  await a.p.getByRole("button", { name: "I cannot come" }).click();
  await expect(a.p.getByTestId("ticket")).toHaveCount(0);
  await b.p.goto(meetup);
  await b.p.getByRole("button", { name: "I am going (free)" }).click();
  await expect(b.p.getByTestId("ticket")).toContainText("You are going!");
  for (const x of [a, b, other]) await x.c.close();
});
