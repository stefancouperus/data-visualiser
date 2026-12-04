import { chooseProjectFile } from "./backup-helpers.js";
import { openInterviewStep } from "./exploration-helpers.js";
import { test, expect } from "@playwright/test";
import { corpus, texts } from "../../src/import.js";
import { establish } from "../../src/interviews.js";
import { fresh } from "../../src/project.js";
import { newView } from "../../src/analysis.js";

test("students can enter later question wording, change its category and remove the link", async ({
  page,
}) => {
  const d = corpus("Journeys", texts("Rider", ["I drive on weekdays."]), [
    "Rider",
  ]);
  establish(d, [
    { label: "Schedule", category: "Work", definition: "Working hours" },
    { label: "Fare", category: "Travel", definition: "Price of a ticket" },
  ]);
  const project = {
    ...fresh(),
    active: d.id,
    datasets: [d],
    views: [newView(d), newView(d)],
  };
  await page.goto("/");
  const file = page.waitForEvent("filechooser");
  await chooseProjectFile(page);
  await (
    await file
  ).setFiles({
    name: "journeys.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await openInterviewStep(page, "codebook");
  const manage = page.getByRole("button", {
    name: "Link questions to categories",
  });
  await manage.click();
  const dialog = page.getByRole("dialog");
  const question = dialog.getByLabel("Interview question");
  const category = dialog.getByLabel("Codebook category");
  const confirm = dialog.getByRole("button", { name: "Confirm link" });
  const saved = dialog.locator("#iv-link-list");
  await expect(
    dialog.getByText(/To find questions in a transcript/),
  ).toBeVisible();
  await expect(confirm).toBeDisabled();
  for (const [words, parent] of [
    ["Who sets your working hours?", "Work"],
    ["How do you pay for travel & fares?", "Travel"],
  ]) {
    await question.selectOption("typed");
    await dialog.locator("#iv-link-wording").fill(words);
    await category.selectOption(parent);
    await confirm.click();
    await expect(saved.getByText(words)).toBeVisible();
  }
  const second = saved
    .locator(".iv-question-link")
    .filter({ hasText: "travel & fares" });
  await expect(second).toContainText("0 answers in 0 interviews");
  await second.getByRole("button", { name: "Edit link" }).click();
  await expect(category).toHaveValue("Travel");
  await category.selectOption("Work");
  await confirm.click();
  await dialog.getByRole("button", { name: "Close" }).click();
  await manage.click();
  await expect(second).toContainText("Work");
  await second.getByRole("button", { name: "Remove link" }).click();
  await expect(second).toHaveCount(0);
  await expect(saved.locator(".iv-question-link")).toHaveCount(1);
  await expect(saved).toContainText("Who sets your working hours?");
});
