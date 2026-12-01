import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { openBackup } from "./backup-helpers.js";
import { selectSurveyQuestions } from "./exploration-helpers.js";

const button = (page, name) => page.getByRole("button", { name, exact: true });
async function upload(page, name = "Commuting") {
  const choose = page.waitForEvent("filechooser");
  await button(page, "Upload Qualtrics export").click();
  await (
    await choose
  ).setFiles({
    name: name + ".csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Transport,Campus,Satisfaction\nTram,North,High\nWalk,South,Low\nTram,North,High",
    ),
  });
}

test("unchecked shortlist changes survive going back to previews and revisiting Questions and roles", async ({
  page,
}) => {
  await page.goto("/");
  await upload(page);
  await selectSurveyQuestions(page);
  await button(page, "Change questions").click();
  const choice = page.getByRole("checkbox", { name: "Campus", exact: true });
  await choice.uncheck();
  await page.goBack();
  await expect(page.locator("#graphic0 svg")).toBeVisible();
  await button(page, "Change questions").click();
  await expect(choice).not.toBeChecked();
  await expect(page.locator("#survey-selection-count")).toHaveText(
    "2 selected",
  );
  await button(page, "Keep previous selection").click();
  await button(page, "Change questions").click();
  await expect(choice).toBeChecked();
});

test("unapplied survey questions survive Back, recovery and a portable backup while figures and evidence stay on the confirmed question", async ({
  page,
}) => {
  await page.goto("/");
  await upload(page);
  await selectSurveyQuestions(page);
  const field = page.getByLabel("Choose a question or column");
  await field.selectOption({ label: "Transport" });
  await page.getByText("Filters and chart options", { exact: true }).click();
  await page.getByLabel("Update the visual as I select").uncheck();
  await field.selectOption({ label: "Campus" });
  const assertDraft = async () => {
    await expect(field.locator("option:checked")).toHaveText("Campus");
    await expect(page.locator("#graphic0")).toContainText("Tram");
    await expect(page.locator("#graphic0")).not.toContainText("North");
  };
  await assertDraft();
  await button(page, "Read underlying responses").click();
  const rows = page.getByRole("dialog").locator("tbody tr");
  await expect(rows).toHaveCount(3);
  await expect(rows.first().locator("td")).toHaveText([
    "Tram",
    "North",
    "High",
  ]);
  await button(page.getByRole("dialog"), "Close").click();
  await button(page, "Save and export").click();
  await page.goBack();
  await assertDraft();
  await button(page, "Change questions").click();
  await button(page, "Home").click();
  await expect(button(page, "Resume project")).toBeVisible();
  await page.reload();
  await button(page, "Resume project").click();
  await button(page, "Preview charts").click();
  await assertDraft();
  await button(page, "Save and export").click();
  const downloaded = page.waitForEvent("download");
  await button(page, "Download project with data").click();
  const zip = await readFile(await (await downloaded).path());
  await button(page, "Home").click();
  await upload(page, "Independent");
  await selectSurveyQuestions(page);
  await expect(
    page.getByRole("button", {
      name: "Apply selection to visual",
      exact: true,
    }),
  ).toHaveCount(0);
  await button(page, "Home").click();
  await openBackup(page, zip);
  await button(page, "Explore").click();
  await assertDraft();
  await button(page, "Apply selection to visual").click();
  await expect(page.locator("#graphic0")).toContainText("North");
  await expect(page.locator("#graphic0")).not.toContainText("Tram");
});

test("changing the approved shortlist keeps a compatible pending question and removes an ineligible one", async ({
  page,
}) => {
  await page.goto("/");
  await upload(page);
  await selectSurveyQuestions(page);
  await page.getByText("Filters and chart options", { exact: true }).click();
  await page.getByLabel("Update the visual as I select").uncheck();
  const field = page.getByLabel("Choose a question or column");
  await field.selectOption({ label: "Campus" });
  await button(page, "Change questions").click();
  await page
    .getByRole("checkbox", { name: "Satisfaction", exact: true })
    .uncheck();
  await button(page, "Preview charts").click();
  await expect(field.locator("option:checked")).toHaveText("Campus");
  await expect(button(page, "Apply selection to visual")).toBeVisible();
  await button(page, "Change questions").click();
  await page.getByRole("checkbox", { name: "Campus", exact: true }).uncheck();
  await button(page, "Preview charts").click();
  await expect(field.locator("option")).toHaveText(["Transport"]);
  await expect(button(page, "Apply selection to visual")).toHaveCount(0);
  await expect(page.locator("#graphic0")).toContainText("Tram");
});
