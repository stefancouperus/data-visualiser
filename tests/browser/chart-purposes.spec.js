import { expect, test } from "@playwright/test";
import { enterResearchGoal } from "./exploration-helpers.js";

const button = (scope, name) =>
  scope.getByRole("button", { name, exact: true });

async function uploadCsv(page, route, rows) {
  await page.goto("/");
  const picker = page.waitForEvent("filechooser");
  await button(page, route).click();
  await (
    await picker
  ).setFiles({
    name: "Workshop data.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(rows.join("\n")),
  });
}

test("a student chooses a distribution chart for a numerical survey question", async ({
  page,
}) => {
  await uploadCsv(page, "Upload Qualtrics export", [
    "StartDate,EndDate,Q1,Q2",
    "Start Date,End Date,Journey time in minutes,Main transport",
    "2026,2026,0,Walk",
    "2026,2026,10,Bicycle",
    "2026,2026,20,Bus",
    "2026,2026,30,Train",
  ]);
  await button(page, "Confirm and explore").click();
  await enterResearchGoal(page);
  await page
    .getByRole("checkbox", { name: "Journey time in minutes", exact: true })
    .check();
  await button(page, "Visualise selected questions").click();
  const panel = page.locator('[data-panel="0"]');
  await expect(
    panel.locator('[data-current-purpose="distributions"]'),
  ).toBeVisible();
  await panel.locator(".chart-picker summary").click();
  const distributions = panel.locator('[data-chart-purpose="distributions"]');
  await expect(distributions.locator('[data-chart="hist"]')).toBeVisible();
  await distributions.locator('[data-chart="box"]').click();
  await expect(panel.locator(".box-plot-mark")).toHaveCount(1);
  await expect(panel.locator(".box-plot-mark title")).toContainText(
    "median 15",
  );
  await button(panel, "Read underlying responses").click();
  const evidence = page.getByRole("dialog");
  await expect(evidence).toContainText("Journey time in minutes");
  await expect(evidence).not.toContainText("Main transport");
});

test("a student switches a single survey answer from counts to its share of valid answers", async ({
  page,
}) => {
  await uploadCsv(page, "Upload Qualtrics export", [
    "StartDate,EndDate,Q1",
    "Start Date,End Date,Preferred route",
    "2026,2026,Canal",
    "2026,2026,Canal",
    "2026,2026,Canal",
    "2026,2026,Market",
    "2026,2026,",
  ]);
  await button(page, "Confirm and explore").click();
  await enterResearchGoal(page);
  await page.getByRole("checkbox", { name: "Preferred route" }).check();
  await button(page, "Visualise selected questions").click();
  const panel = page.locator('[data-panel="0"]');
  const picker = panel.locator(".chart-picker");
  await expect(panel.locator('[data-current-purpose="amounts"]')).toBeVisible();
  await picker.locator("summary").click();
  await picker
    .locator('[data-act="chartmeasure"][data-unit="percent"]')
    .click();
  await expect(
    panel.locator('[data-current-purpose="proportions"]'),
  ).toBeVisible();
  const figure = panel.locator("#graphic0");
  await expect(figure).toContainText("75%");
  await expect(figure).toContainText("25%");
  await expect(figure).toContainText("4 valid of 5 selected");
  if (!(await picker.evaluate((element) => element.open)))
    await picker.locator("summary").click();
  await picker.locator('[data-act="chartmeasure"][data-unit="count"]').click();
  await expect(panel.locator('[data-current-purpose="amounts"]')).toBeVisible();
  await expect(figure).toContainText("Canal");
});

test("a student compares coded interview counts and shares and checks the original evidence", async ({
  page,
}) => {
  await uploadCsv(page, "Upload coded interviews", [
    "Interview code,Interview text,Passage ID,Codes",
    "North,Bus fares rose,1,Cost",
    "North,Bus fares rose,1,Access",
    "North,There is no Sunday service,2,Access",
    "South,I buy a discounted ticket,1,Cost",
  ]);
  await button(page, "Continue").click();
  await button(page, "Continue").click();
  await enterResearchGoal(page);
  for (const source of ["North", "South"]) {
    await button(page, "Mark this interview as checked").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText(source);
    await button(dialog, "Mark as checked").click();
  }
  await button(page, "Coding complete · explore themes").click();
  await button(page, "Compare themes").click();
  await page.getByRole("checkbox", { name: "Cost", exact: true }).check();
  await page.getByRole("checkbox", { name: "Access", exact: true }).check();
  const panel = page.locator('[data-panel="0"]');
  const figure = panel.locator("#graphic0");
  const amounts = panel.locator('[data-chart-purpose="amounts"]');
  await amounts.locator('[data-chart="dots"]').click();
  await expect(figure.locator('[data-theme-view="dots"]')).toBeVisible();
  await page.getByLabel("Show for each interview").selectOption("themeShare");
  const proportions = panel.locator('[data-chart-purpose="proportions"]');
  await proportions.locator('[data-chart="stack"]').click();
  const cell = figure.locator(
    '[data-theme-view="stack"] [data-theme="Cost"][data-comparison="North"]',
  );
  await expect(cell).toHaveAttribute("aria-description", /1 of 2/);
  await cell.click();
  const evidence = page.getByRole("dialog");
  await expect(evidence).toContainText("Bus fares rose");
  await expect(evidence).not.toContainText("There is no Sunday service");
  await expect(evidence).not.toContainText("I buy a discounted ticket");
});

test("selecting two numerical survey questions surfaces their relationship", async ({
  page,
}) => {
  await uploadCsv(page, "Upload Qualtrics export", [
    "StartDate,EndDate,Q1,Q2",
    "Start Date,End Date,Weekly journeys,Travel spending",
    "2026,2026,2,6",
    "2026,2026,1,4",
    "2026,2026,4,11",
    "2026,2026,3,7",
  ]);
  await button(page, "Confirm and explore").click();
  await enterResearchGoal(page);
  await page.getByRole("checkbox", { name: "Weekly journeys" }).check();
  await page.getByRole("checkbox", { name: "Travel spending" }).check();
  await button(page, "Visualise selected questions").click();
  const panel = page.locator('[data-panel="0"]');
  await expect(
    panel.locator('[data-current-purpose="relationships"]'),
  ).toBeVisible();
  const figure = panel.locator("#graphic0");
  await expect(figure).toContainText("Weekly journeys");
  await expect(figure).toContainText("Travel spending");
  await expect(figure.locator("svg circle")).toHaveCount(4);
});
