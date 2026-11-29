import { addPasskeyDevice, expect, sendQie, test, uniqueHandle } from "./helpers";

/**
 * A course with a free preview, a lesson that opens on buying and a lesson that opens a week later.
 * The words of a closed lesson never leave the server.
 */
test("a course: free preview, buying opens lessons, a later lesson waits, progress is kept", async ({ page, context, browser, problems, expected, shot }, info) => {
  void problems;
  void shot;
  expected.push(/status of 40[34]/);
  test.setTimeout(300_000);
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("sensei");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });

  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Course/ }).click();
  await page.getByLabel("Title", { exact: true }).fill("Draw sleepy cats");
  await page.getByLabel("Course price in dollars").fill("6");
  await page.getByLabel("Course price in dollars").blur();
  const lesson = async (n: number, title: string, words: string, opts: { free?: boolean; days?: string } = {}) => {
    if (n > 1) await page.getByRole("button", { name: "Add a lesson" }).click();
    await page.getByLabel(`Lesson ${n} title`).fill(title);
    const free = page.getByLabel(`Lesson ${n} is a free preview`);
    if (opts.free) await free.check();
    else await free.uncheck();
    if (opts.days) await page.getByLabel(`Lesson ${n} opens after days`).fill(opts.days);
    await page.getByLabel(`Lesson ${n} words`).fill(words);
    await page.getByRole("button", { name: `Save lesson ${n}` }).click();
    await expect(page.getByText(`Lesson ${n} saved.`)).toBeVisible({ timeout: 30_000 });
  };
  await lesson(1, "The round head", "FREE-WORDS start with a soft circle", { free: true });
  await lesson(2, "Sleepy eyes", "PAID-WORDS two curves, like a smile turned over");
  await lesson(3, "The whole cat", "LATER-WORDS put it all together", { days: "7" });
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  await page.screenshot({ path: `e2e/shots/${info.project.name}/210-course-editor.png`, fullPage: true });
  const owner = await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet as string);
  const course = await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks.find((b: { type: string }) => b.type === "course") as { id: string; lessons: { id: string }[] });
  const home = `/${handle}/course/${course.id}`;
  const lessonUrl = (i: number) => `${home}/${course.lessons[i].id}`;
  const api = (i: number) => `/api/courses?owner=${owner}&block=${course.id}&lesson=${course.lessons[i].id}`;

  // a stranger: the preview is readable, the rest is not, and its words are not in the page or the API
  const sc = await browser.newContext({ ...info.project.use });
  const student = await sc.newPage();
  await addPasskeyDevice(sc, student);
  await student.goto(`/${handle}`);
  await student.getByRole("link", { name: /Draw sleepy cats/ }).click();
  await expect(student.getByTestId("lesson")).toHaveCount(3);
  await expect(student.locator('[data-testid="lesson"][data-open="true"]')).toHaveCount(1);
  await student.screenshot({ path: `e2e/shots/${info.project.name}/211-course.png`, fullPage: true });
  await student.getByRole("link", { name: /The round head/ }).click();
  await expect(student.getByTestId("lesson-body")).toContainText("FREE-WORDS");
  const html = await (await student.goto(lessonUrl(1)))!.text();
  expect(html).not.toContain("PAID-WORDS");
  await expect(student.getByTestId("lesson-locked")).toContainText("This lesson is for buyers");
  for (const i of [1, 2]) {
    const text = await student.evaluate(async (u) => (await fetch(u)).text(), api(i));
    expect(text).not.toContain("PAID-WORDS");
    expect(text).not.toContain("LATER-WORDS");
  }

  // buy from the locked lesson
  await student.getByRole("link", { name: "Buy the course for $6" }).click();
  await student.getByRole("button", { name: "Smile to pay $6.00" }).click();
  await expect(student).toHaveURL(/\/add-money/);
  await sendQie((await student.getByTestId("address").textContent())!.trim() as `0x${string}`, "300");
  await expect(student.getByTestId("pocket")).toContainText("The money arrived", { timeout: 20_000 });
  await student.getByRole("link", { name: "Back to pay" }).click();
  await student.getByRole("button", { name: "Smile to pay $6.00" }).click();
  await expect(student.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await student.getByRole("link", { name: "Start the course" }).click();

  // the day-0 lesson is open, the day-7 lesson waits and still gives nothing away
  await expect(student.getByTestId("progress")).toContainText("0 of 3 done");
  await expect(student.locator('[data-testid="lesson"][data-open="true"]')).toHaveCount(2);
  await expect(student.getByTestId("lesson").nth(2)).toContainText("opens in 7 days");
  await student.getByRole("link", { name: /Sleepy eyes/ }).click();
  await expect(student.getByTestId("lesson-body")).toContainText("PAID-WORDS two curves");
  await student.getByLabel("I finished this lesson").check();
  await expect(student.getByText("Next: The whole cat (opens in 7 days)")).toBeVisible();
  await student.screenshot({ path: `e2e/shots/${info.project.name}/212-lesson.png`, fullPage: true });
  await student.goto(lessonUrl(2));
  await expect(student.getByTestId("lesson-locked")).toContainText("This lesson opens in 7 days");
  expect(await student.evaluate(async (u) => (await fetch(u)).text(), api(2))).not.toContain("LATER-WORDS");
  // a closed lesson cannot be ticked off
  expect(
    await student.evaluate(async ([o, b, l]) => (await fetch("/api/courses", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ owner: o, blockId: b, lessonId: l, done: true }) })).status, [owner, course.id, course.lessons[2].id]),
  ).toBe(403);
  await student.goto(home);
  await expect(student.getByTestId("progress")).toContainText("1 of 3 done");

  // only the owner can write a lesson, and the owner reads everything
  expect(
    await student.evaluate(async ([b, l]) => (await fetch("/api/courses", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ blockId: b, lessonId: l, body: "HACKED" }) })).status, [course.id, course.lessons[0].id]),
  ).toBe(404);
  await student.goto(lessonUrl(0));
  await expect(student.getByTestId("lesson-body")).toContainText("FREE-WORDS");
  await page.goto(home);
  await expect(page.getByTestId("progress")).toContainText("Your course · 1 student");
  await page.goto(lessonUrl(2));
  await expect(page.getByTestId("lesson-body")).toContainText("LATER-WORDS");
  await sc.close();
});
