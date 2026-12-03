import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { strFromU8, unzipSync } from "fflate";
import { selectSurveyQuestions } from "./exploration-helpers.js";
import { backupContents, openBackup } from "./backup-helpers.js";

const button = (root, name) => root.getByRole("button", { name, exact: true });
const answers = [
  "Strongly disagree",
  "Disagree",
  "Neither agree nor disagree",
  "Agree",
  "Strongly agree",
  "Strongly agree",
  "",
];
const modes = ["Walk", "Cycle", "Bus", "Walk", "Cycle", "Bus", "Walk"];

async function upload(page) {
  await page.goto("/");
  const pick = page.waitForEvent("filechooser");
  await button(page, "Upload Qualtrics export").click();
  await (
    await pick
  ).setFiles({
    name: "routes.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      [
        "StartDate,EndDate,Q1,Q2,Q3",
        "Start Date,End Date,Good lighting,Clear signs,Travel mode",
        ...answers.map((answer, i) =>
          [
            "2026",
            "2026",
            answer,
            answers[(i + 2) % answers.length],
            modes[i],
          ].join(","),
        ),
      ].join("\n"),
    ),
  });
  await selectSurveyQuestions(page);
  await page.locator('[data-panel="0"] [data-key="x"]').selectOption("c2");
}

async function applyAgreementGroups(page) {
  await button(page, "Combine answer options").click();
  const dialog = page.getByRole("dialog");
  await button(dialog, "Use three categories").click();
  await button(dialog, "Apply combinations").click();
  await expect(
    dialog,
    (await page.locator("#formerror").allTextContents()).join(""),
  ).toBeHidden();
}

test("keyboard grouping keeps edits across categories and protects them on Back and refresh", async ({
  page,
}) => {
  await upload(page);
  await page.setViewportSize({ width: 375, height: 740 });
  const open = button(page, "Combine answer options");
  await open.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  const preset = button(dialog, "Use three categories");
  const name = dialog.getByLabel("Name for these answers");
  const permitsRefresh = () =>
    page.evaluate(() =>
      window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
    );
  await expect(preset).toBeFocused();
  expect(await permitsRefresh()).toBe(true);
  await page.keyboard.press("Enter");
  await expect(button(dialog, "Change Disagree")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(name).toBeFocused();
  await name.fill("Negative");
  await button(dialog, "Change Agree").click();
  await name.fill("Positive");
  expect(await permitsRefresh()).toBe(false);
  await page.goBack();
  await expect(dialog).toBeVisible();
  await expect(name).toHaveValue("Positive");
  await expect(button(dialog, "Change Negative")).toBeVisible();
  await button(dialog, "Apply combinations").click();
  await expect(button(page, "Edit answer groups")).toBeFocused();
  for (const label of ["Negative", "Positive"])
    await expect(
      page.locator(`#graphic0 [data-code="${label}"]`),
    ).toBeVisible();
  expect(await permitsRefresh()).toBe(true);
});

test("a grouped survey preview keeps its counts, original evidence and explanation through save, export and restoration", async ({
  page,
  browser,
}) => {
  await page.addInitScript(() =>
    sessionStorage.setItem("dv-session", "synthetic"),
  );
  const calls = [];
  await page.route("**/ask", (route) => {
    calls.push(route.request().postDataJSON().context);
    return route.fulfill({
      json: {
        answer: JSON.stringify({
          action: "answer",
          readingChoices: { left: 0 },
          explanation: "There are 999 respondents.",
        }),
      },
    });
  });
  await upload(page);
  await applyAgreementGroups(page);
  const graphic = page.locator("#graphic0");
  const agree = graphic.locator('[data-code="Agree"]').first();
  await expect(agree).toBeVisible();
  await agree.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("3 records in selection");
  expect(await dialog.getByRole("row").allTextContents()).toHaveLength(4);
  const evidence = await dialog.getByRole("row").all();
  expect(
    await Promise.all(
      evidence.slice(1).map((r) => r.getByRole("cell").first().textContent()),
    ),
  ).toEqual(["Agree", "Strongly agree", "Strongly agree"]);
  await button(dialog, "Close").click();
  await button(page, "Data bot").click();
  const bot = page.locator("#data-bot");
  await bot.locator("#question").fill("What does this preview show?");
  await button(bot, "Send").click();
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0].views[0].records).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ label: "Agree", n: 3, den: 6 }),
      expect.objectContaining({ label: "Disagree", n: 2, den: 6 }),
    ]),
  );
  await bot.locator("#question").fill("How many respondents chose Agree?");
  await button(bot, "Send").click();
  await expect(bot.locator(".msg-assistant").last()).toContainText(
    /3 of 6.*50%/,
  );
  expect(calls).toHaveLength(1);
  await button(bot, "Close").click();
  await button(page, "Fine-tune this figure").click();
  await expect(button(page, "Edit answer groups")).toBeVisible();
  await button(page, "Edit visual").click();
  await dialog.getByText("Edit labels and order").click();
  const labels = dialog.getByRole("group", { name: "Category labels" });
  await labels.getByLabel("Choose a label").selectOption("Agree");
  await labels.getByLabel("Display this label as").fill("Favourable");
  await button(dialog, "Apply to visual").click();
  const note = /“Favourable” includes “Agree” and “Strongly agree”/;
  await expect
    .poll(async () =>
      (await graphic.locator("svg text").allTextContents()).join(" "),
    )
    .toMatch(note);
  await button(page, "Data bot").click();
  await bot.locator("#question").fill("How many respondents chose Favourable?");
  await button(bot, "Send").click();
  await expect(bot.locator(".msg-assistant").last()).toContainText(
    /3 of 6.*Favourable/,
  );
  expect(calls).toHaveLength(1);
  await button(bot, "Close").click();
  await button(page, "Save visual").click();
  await dialog.getByLabel("Visual name").fill("Grouped lighting");
  await button(dialog, "Save to project").click();
  await page.getByLabel("Image format").selectOption("svg");
  const file = page.waitForEvent("download");
  await button(page, "Download figure").click();
  const svg = await readFile(await (await file).path(), "utf8");
  expect(svg).toContain("Strongly agree");
  expect(svg).toContain("Strongly disagree");
  const exportedCounts = await page.evaluate((markup) => {
    const doc = new DOMParser().parseFromString(markup, "image/svg+xml");
    const texts = Array.from(doc.querySelectorAll("text"));
    return ["Disagree", "Neither agree nor disagree", "Favourable"].map(
      (label) => {
        const row = texts.find((t) => t.textContent === label);
        return texts.find(
          (t) => t !== row && t.getAttribute("y") === row?.getAttribute("y"),
        )?.textContent;
      },
    );
  }, svg);
  expect(exportedCounts).toEqual(["2", "1", "3"]);
  const exportedText = await page.evaluate(
    (markup) =>
      Array.from(
        new DOMParser()
          .parseFromString(markup, "image/svg+xml")
          .querySelectorAll("text"),
        (node) => node.textContent,
      ).join(" "),
    svg,
  );
  expect(exportedText).toMatch(note);
  await button(page, "Save and export").click();
  const backup = page.waitForEvent("download");
  await button(page, "Download project with data").click();
  const bytes = await readFile(await (await backup).path());
  const project = backupContents(bytes);
  expect(project.workLog.some(entry => entry.title === "Edited answer groups or labels")).toBe(true);
  const archive = unzipSync(bytes);
  const report = Object.keys(archive).find(file => file.endsWith(".docx"));
  expect(strFromU8(unzipSync(archive[report])["word/document.xml"])).toMatch(note);
  expect(project.datasets[0].rows.map((r) => r.c2)).toEqual(answers);
  const reopened = await browser.newPage();
  try {
    await reopened.goto("/");
    await openBackup(reopened, bytes);
    await button(reopened, "Save and export").click();
    await button(
      reopened.locator(".check-item").filter({ hasText: "Grouped lighting" }),
      "Open visual",
    ).click();
    await expect(button(reopened, "Edit answer groups")).toBeVisible();
    expect(
      (await reopened.locator("#graphic0 svg text").allTextContents()).join(
        " ",
      ),
    ).toMatch(note);
    await reopened.locator('#graphic0 [data-code="Agree"]').first().click();
    await expect(reopened.getByRole("dialog")).toContainText(
      "3 records in selection",
    );
    await button(reopened.getByRole("dialog"), "Close").click();
    await button(reopened, "Undo answer grouping").click();
    await expect(button(reopened, "Combine answer options")).toBeVisible();
    await expect(
      reopened
        .locator("#graphic0")
        .getByText("Strongly agree", { exact: true }),
    ).toBeVisible();
    await expect(
      reopened.locator("#graphic0").getByText("Agree", { exact: true }),
    ).toBeVisible();
    await expect(reopened.locator("#graphic0")).not.toContainText("Favourable");
  } finally {
    await reopened.close();
  }
});

test("the editor guards duplicate names and the bot clarifies names differing only in capitalisation", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("dv-session", "synthetic"));
  await page.route("**/ask", route => route.abort());
  await upload(page);
  await applyAgreementGroups(page);
  await button(page, "Fine-tune this figure").click();
  await button(page, "Edit visual").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Edit labels and order").click();
  const labels = dialog.getByRole("group", { name: "Category labels" });
  await labels.getByLabel("Choose a label").selectOption("Agree");
  await labels.getByLabel("Display this label as").fill("Disagree");
  await button(dialog, "Apply to visual").click();
  await expect(dialog).toContainText("Give each label a distinct name");
  await labels.getByLabel("Display this label as").fill("disagree");
  await button(dialog, "Apply to visual").click();
  await button(page, "Data bot").click();
  const bot = page.locator("#data-bot");
  await bot.locator("#question").fill("How many respondents chose Disagree?");
  await button(bot, "Send").click();
  await expect(bot.locator(".msg-assistant").last()).toContainText("same displayed name");
  await bot.locator("#question").fill("How many chose the original option Disagree?");
  await button(bot, "Send").click();
  await expect(bot.locator(".msg-assistant").last()).toContainText(/1 of 6.*Disagree/);
});

test("manually combining nominal options keeps untouched answers and reopening the editor preserves the choices", async ({
  page,
}) => {
  await upload(page);
  await page.locator('[data-panel="0"] [data-key="x"]').selectOption("c4");
  await button(page, "Combine answer options").click();
  const dialog = page.getByRole("dialog");
  await expect(button(dialog, "Use three categories")).toHaveCount(0);
  await dialog.getByLabel("Walk", { exact: true }).check();
  await dialog.getByLabel("Cycle", { exact: true }).check();
  await dialog.getByLabel("Name for these answers").fill("Active travel");
  await button(dialog, "Apply combinations").click();
  const graphic = page.locator("#graphic0");
  await expect(graphic.getByText("Bus", { exact: true })).toBeVisible();
  await graphic.locator('[data-code="Active travel"]').first().click();
  await expect(dialog).toContainText("5 records in selection");
  await button(dialog, "Close").click();
  await button(page, "Edit answer groups").click();
  await expect(dialog).toContainText("Active travel");
  await button(dialog, "Cancel").click();
});

test("rename the last option, inspect its original records, then restore just that name", async ({ page }) => {
  await upload(page);
  await page.locator('[data-panel="0"] [data-key="x"]').selectOption("c4");
  await button(page, "Combine answer options").click();
  const dialog = page.getByRole("dialog");
  const name = dialog.getByLabel("Name for these answers");
  await dialog.getByLabel("Walk", { exact: true }).check();
  await dialog.getByLabel("Cycle", { exact: true }).check();
  await name.fill("Active travel");
  await button(dialog, "Add another combination").click();
  await name.fill("By bus");
  await expect(dialog.getByRole("checkbox", { name: "Bus", exact: true })).toBeChecked();
  await button(dialog, "Apply combinations").click();

  const mark = label => page.locator(`#graphic0 [data-code="${label}"]`).first();
  await expect(mark("By bus")).toBeVisible();
  await page.locator('.preview-chart-list [data-chart="dots"]').click();
  await page.reload();
  await mark("By bus").click();
  await expect(dialog).toContainText("2 records in selection");
  await expect(dialog.getByRole("cell", { name: "Bus", exact: true })).toHaveCount(2);
  await button(dialog, "Close").click();
  await button(page, "Edit answer groups").click();
  await button(dialog, "Change By bus").click();
  await name.fill("Bus passengers");
  await button(dialog, "Apply combinations").click();
  await expect(mark("Bus passengers")).toBeVisible();
  await button(page, "Edit answer groups").click();
  await button(dialog, "Restore Bus passengers").click();
  await button(dialog, "Apply combinations").click();
  await expect(mark("Bus")).toBeVisible();
  await expect(mark("Active travel")).toBeVisible();
  await button(page, "Undo answer grouping").click();
  for (const label of ["Walk", "Cycle", "Bus"])
    await expect(page.locator("#graphic0").getByText(label, { exact: true })).toBeVisible();
});

test("a shared agreement grouping on an overlay preserves each question's denominator and original subgroup evidence", async ({
  page,
}) => {
  await upload(page);
  await page
    .getByLabel("What would you like to find out?")
    .selectOption("survey-profile");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Good lighting").check();
  await dialog.getByLabel("Clear signs").check();
  await button(dialog, "Preview overlay").click();
  await page
    .getByLabel("Compare by group")
    .selectOption({ label: "Travel mode" });
  await applyAgreementGroups(page);
  const plot = page.locator('#graphic0 [data-survey-view="profile"]');
  const lighting = plot.getByRole("button", {
    name: /Good lighting · Cycle · Agree ·/,
  });
  await expect(lighting).toHaveAccessibleName(/50% \(1 of 2\)/);
  await expect(
    plot.getByRole("button", { name: /Clear signs · Cycle · Agree ·/ }),
  ).toHaveAccessibleName(/100% \(1 of 1\)/);
  await lighting.click();
  await expect(dialog).toContainText("Showing 1 of 1 matching records");
  await expect(
    dialog.getByRole("cell", { name: "Strongly agree", exact: true }),
  ).toHaveCount(1);
  await button(dialog, "Close").click();
  await button(page, "Fine-tune this figure").click();
  await expect(lighting).toHaveAccessibleName(/50% \(1 of 2\)/);
});

test("a joint heatmap reuses each question's combined answers and opens the original pair", async ({ page }) => {
  await upload(page);
  await page.getByLabel("What would you like to find out?").selectOption("survey-profile");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Good lighting").check();
  await dialog.getByLabel("Clear signs").check();
  await button(dialog, "Preview overlay").click();
  await applyAgreementGroups(page);
  await page.getByLabel("What would you like to see?").selectOption("together");
  await page.locator('[data-chart="grid"]').click();
  const cell = page.locator('#graphic0 [data-pattern-row][data-source="Agree"][data-code="Agree"]');
  await expect(cell).toHaveAttribute("aria-description", /1 of 5/);
  await cell.click();
  await expect(dialog.locator("tbody tr td")).toHaveText(["Agree", "Strongly agree"]);
});
