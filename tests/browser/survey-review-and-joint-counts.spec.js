import { selectSurveyQuestions } from "./exploration-helpers.js";
import { test, expect } from "@playwright/test";
import { backupContents, openBackup } from "./backup-helpers.js";

for (const choice of ["exclude", "keep"]) {
  test(`Qualtrics preview choice ${choice} disappears, survives reopening and sets the joint-count denominator`, async ({
    page,
  }) => {
    const included = choice === "keep";
    await page.addInitScript(() =>
      sessionStorage.setItem("dv-session", "test"),
    );
    let asks = 0;
    await page.route("**/ask", (r) => {
      asks++;
      return r.abort();
    });
    await page.goto("/");
    const btn = (scope, name) =>
      scope.getByRole("button", { name, exact: true });
    const file = page.waitForEvent("filechooser");
    await btn(page, "Upload Qualtrics export").click();
    await (
      await file
    ).setFiles({
      name: "workshop.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "StartDate,Status,Q1,Q2\nStart Date,Response Type,Ferries,Buses\n1,Survey Preview,Yes,Yes\n2,IP Address,Yes,Yes\n3,IP Address,No,Yes\n4,IP Address,Yes,No\n5,IP Address,Yes,\n6,IP Address,No,No",
      ),
    });
    const previews = page.getByRole("group", {
      name: "Qualtrics preview responses",
    });
    await expect(previews).toContainText("1 of 6");
    const pick = (name) => page.getByRole("checkbox", { name, exact: true });
    await expect(
      page.getByRole("heading", { name: "Choose your survey questions" }),
    ).toBeVisible();
    await expect(btn(page, "Confirm and explore")).toHaveCount(0);
    await expect(
      page.getByText("Review fields and import settings", { exact: true }),
    ).not.toBeVisible();
    await pick("Ferries").check();
    await pick("Buses").check();
    const next = btn(page, "Preview charts");
    if (await next.isEnabled()) await next.click();
    await expect(previews).toBeVisible();
    await expect(page.locator("#graphic0")).toHaveCount(0);
    await btn(
      previews,
      included ? "Keep previews" : "Exclude previews",
    ).click();
    await expect(previews).toHaveCount(0);
    await expect(page.locator("#autosave-status")).toContainText(
      "Saved on this device",
    );
    await page.reload();
    await btn(page, "Resume project").click();
    await expect(pick("Ferries")).toBeChecked();
    await expect(pick("Buses")).toBeChecked();
    await expect(previews).toHaveCount(0);
    await selectSurveyQuestions(page);
    await btn(page, "Compare questions by group").click();
    for (const name of ["Ferries", "Buses"])
      await page.getByRole("checkbox", { name, exact: true }).check();
    await btn(page, "Data bot").click();
    const bot = page.locator("#data-bot");
    const reply = bot.locator(".msg-assistant").last();
    for (const [question, answer] of [
      [
        "How many chose Yes on both selected questions?",
        included ? "2 of 5 (40%)" : "1 of 4 (25%)",
      ],
      [
        "How many chose Yes on at least one of the selected questions?",
        included ? "4 of 5 (80%)" : "3 of 4 (75%)",
      ],
    ]) {
      await bot.locator("#question").fill(question);
      await btn(bot, "Send").click();
      await expect(reply).toContainText(answer);
      await expect(reply).toContainText("1 had a missing answer");
    }
    await bot.locator("summary").filter({ hasText: "Chat tools" }).click();
    await btn(bot, "Combine answers").click();
    const dialog = page.getByRole("dialog");
    for (const name of ["Ferries", "Buses"])
      await dialog
        .getByRole("group", { name, exact: true })
        .getByLabel("No", { exact: true })
        .check();
    await dialog
      .getByLabel("How should I count respondents?")
      .selectOption("all");
    await btn(dialog, "Calculate totals").click();
    await expect(reply).toContainText(
      included ? "1 of 5 (20%)" : "1 of 4 (25%)",
    );
    await expect(reply).toContainText("every selected question");
    expect(asks).toBe(0);
    await btn(bot, "Close").click();
    await btn(page, "Save and export").click();
    const dl = page.waitForEvent("download");
    await btn(page, "Download project with data").click();
    const chunks = [];
    for await (const chunk of await (await dl).createReadStream())
      chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    const backup = backupContents(bytes);
    expect(backup.datasets[0].previewDecision).toBe(choice);
    expect(backup.datasets[0].rules).toEqual(
      included ? [] : [{ field: "c1", value: "Survey Preview" }],
    );
    expect(
      backup.workLog
        .filter((e) => e.title.includes("Qualtrics preview responses"))
        .map((e) => e.title),
    ).toEqual([
      included
        ? "Kept Qualtrics preview responses"
        : "Excluded Qualtrics preview responses",
    ]);
    await btn(page, "Home").click();
    await openBackup(page, bytes);
    await btn(page, "Questions and roles").click();
    await expect(pick("Ferries")).toBeChecked();
    await expect(previews).toHaveCount(0);
  });
}
