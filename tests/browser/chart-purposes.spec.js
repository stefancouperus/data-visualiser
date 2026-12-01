import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { enterResearchGoal } from "./exploration-helpers.js";

const button = (scope, name) =>
  scope.getByRole("button", { name, exact: true });

test("the same two survey questions show within-person pairs or separate answer distributions with matching evidence", async ({
  page,
}) => {
  await uploadCsv(page, "Upload Qualtrics export", [
    "StartDate,EndDate,Q1,Q2,Q3",
    "Start Date,End Date,Bus use,Train use,Private notes",
    "2026,2026,Often,Rarely,Hidden value",
    "2026,2026,Often,Rarely,Hidden value",
    "2026,2026,Rarely,Often,Hidden value",
    "2026,2026,Often,,Hidden value",
  ]);
  await button(page, "Confirm and explore").click();
  await enterResearchGoal(page);
  for (const q of ["Bus use", "Train use"])
    await page.getByRole("checkbox", { name: q, exact: true }).check();
  await button(page, "Preview charts").click();
  const panel = page.locator('[data-panel="0"]');
  const figure = panel.locator("#graphic0");
  await panel.locator('[data-key="task"]').selectOption("patterns");
  for (const q of ["Bus use", "Train use"])
    await panel.getByRole("checkbox", { name: q, exact: true }).check();
  await panel.locator('[data-key="groupBy"]').selectOption("");
  await panel.locator('[data-key="patternMode"]').selectOption("together");
  await panel.locator('[data-chart="grid"]').click();
  const cell = figure.locator(
    '[data-pattern-row][data-source="Often"][data-code="Rarely"]',
  );
  await expect(cell.locator("text")).toHaveText("2");
  const column = await cell.evaluate((g) => {
    const box = g.querySelector("rect").getBBox();
    const header = [...g.ownerSVGElement.querySelectorAll("text")].find(
      (t) => t.querySelector("title")?.textContent === g.dataset.code,
    );
    return {
      anchor: getComputedStyle(header).textAnchor,
      offset: Number(header.getAttribute("x")) - box.x - box.width / 2,
    };
  });
  expect(column.anchor).toBe("middle");
  expect(Math.abs(column.offset)).toBeLessThan(0.01);
  const thumbnail = panel.locator('[data-thumbnail="grid"] img');
  await expect(thumbnail).toHaveAttribute("src", /^data:image/);
  expect(decodeURIComponent(await thumbnail.getAttribute("src"))).not.toMatch(
    /Hidden value|Private notes/,
  );
  await cell.click();
  const evidence = page.getByRole("dialog");
  await expect(evidence).toContainText("2 of 2 matching records");
  await expect(evidence.getByRole("columnheader")).toHaveCount(2);
  await expect(evidence).not.toContainText("Hidden value");
  await button(evidence, "Close").click();
  await panel.locator('[data-key="patternMode"]').selectOption("separate");
  await panel.locator('[data-chart="stack"]').click();
  const segment = figure.getByRole("button", { name: /Bus use · Often · 75%/ });
  await expect(segment).toHaveAccessibleName(/3 of 4/);
  await segment.click();
  await expect(evidence).toContainText("3 of 3 matching records");
  await button(evidence, "Close").click();
  await panel.locator('[data-key="patternMode"]').selectOption("together");
  await panel.locator('[data-chart="grid"]').click();
  await button(page, "Save and export").click();
  await page.getByLabel("Image format").selectOption("svg");
  const download = page.waitForEvent("download");
  await button(page, "Download figure").click();
  const exported = await readFile(await (await download).path(), "utf8");
  expect(exported).toMatch(/Rows · Bus use/);
  expect(exported).toMatch(/Columns · Train use/);
  expect(exported).not.toMatch(/Private notes|Hidden value/);
});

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
  await button(page, "Preview charts").click();
  const panel = page.locator('[data-panel="0"]');
  await expect(
    panel.locator('[data-current-purpose="distributions"]'),
  ).toBeVisible();
  await expect(
    panel.locator('[data-chart="hist"][data-chart-purpose="distributions"]'),
  ).toBeVisible();
  await panel.locator('[data-chart="cumulative"]').click();
  await expect(
    panel.locator("#graphic0 path[data-cumulative-group]"),
  ).toHaveCount(1);
  await expect(panel.locator("#graphic0")).toContainText(
    "% at or below each value",
  );
  await panel.locator('[data-chart="box"]').click();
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
  await button(page, "Preview charts").click();
  const panel = page.locator('[data-panel="0"]');
  await expect(panel.locator('[data-current-purpose="amounts"]')).toBeVisible();
  await panel.locator('[data-act="chartmeasure"][data-unit="percent"]').click();
  await expect(
    panel.locator('[data-current-purpose="proportions"]'),
  ).toBeVisible();
  const figure = panel.locator("#graphic0");
  await expect(figure).toContainText("75%");
  await expect(figure).toContainText("25%");
  await expect(figure).toContainText("4 valid of 5 selected");
  await panel.locator('[data-act="chartmeasure"][data-unit="count"]').click();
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
  await panel
    .locator('[data-chart="dots"][data-chart-purpose="amounts"]')
    .click();
  await expect(figure.locator('[data-theme-view="dots"]')).toBeVisible();
  await page.getByLabel("Show for each interview").selectOption("themeShare");
  await panel
    .locator('[data-chart="stack"][data-chart-purpose="proportions"]')
    .click();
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
  await button(page, "Preview charts").click();
  const panel = page.locator('[data-panel="0"]');
  await expect(
    panel.locator('[data-current-purpose="relationships"]'),
  ).toBeVisible();
  const figure = panel.locator("#graphic0");
  await expect(figure).toContainText("Weekly journeys");
  await expect(figure).toContainText("Travel spending");
  await expect(figure.locator("svg circle")).toHaveCount(4);
  await panel.locator('[data-chart="density"]').click();
  const cell = figure
    .locator("[data-code]")
    .filter({ has: page.locator("text", { hasText: /^1$/ }) })
    .first();
  await cell.click();
  const source = page.getByRole("dialog");
  await expect(source).toContainText("1 records in selection");
  await expect(source).toContainText("Weekly journeys");
  await expect(source).toContainText("Travel spending");
});
