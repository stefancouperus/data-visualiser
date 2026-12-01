import { expect, test } from "@playwright/test";
import { selectSurveyQuestions } from "./exploration-helpers.js";

test("equal survey profiles keep their denominators and link to different respondents", async ({
  page,
}) => {
  const button = (root, name) =>
    root.getByRole("button", { name, exact: true });
  await page.goto("/");
  const picker = page.waitForEvent("filechooser");
  await button(page, "Upload Qualtrics export").click();
  await (
    await picker
  ).setFiles({
    name: "facility-feedback.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      [
        "StartDate,EndDate,Q1,Q2,Q3",
        "Start Date,End Date,Good lighting,Clear signage,Site",
        "2026,2026,Agree,Agree,East",
        "2026,2026,Agree,Disagree,East",
        "2026,2026,Disagree,Agree,East",
        "2026,2026,Disagree,Disagree,East",
        "2026,2026,Agree,,West",
        "2026,2026,Agree,Disagree,West",
        "2026,2026,,Agree,West",
      ].join("\n"),
    ),
  });
  await button(page, "Confirm and explore").click();
  await selectSurveyQuestions(page);

  await page
    .getByLabel("What would you like to find out?")
    .selectOption("survey-profile");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Good lighting").check();
  await dialog.getByLabel("Clear signage").check();
  await button(dialog, "Preview overlay").click();
  await page.getByLabel("Compare by group").selectOption({ label: "Site" });

  const figure = page.locator('#graphic0 [data-survey-view="profile"]');
  const point = (question, group) =>
    figure.getByRole("button", {
      name: new RegExp(question + " · " + group + " · Agree ·"),
    });
  await expect(figure.locator("[data-profile-panel]")).toHaveCount(2);
  await expect(
    figure.locator('[data-profile-panel="East"] [data-pattern-row]'),
  ).toHaveCount(4);
  for (const q of ["Good lighting", "Clear signage"])
    await expect(point(q, "East")).toHaveAccessibleName(/50% \(2 of 4\)/);
  await expect(point("Good lighting", "West")).toHaveAccessibleName(
    /100% \(2 of 2\)/,
  );

  await page
    .getByLabel("What should share the same plot?")
    .selectOption("groups");
  await expect(
    figure.locator('[data-profile-panel="Good lighting"] [data-pattern-row]'),
  ).toHaveCount(4);
  await expect(point("Clear signage", "West")).toHaveAccessibleName(
    /50% \(1 of 2\)/,
  );
  await point("Clear signage", "East").click();
  const responseRows = await dialog
    .locator("tbody tr")
    .evaluateAll((rows) =>
      rows.map((row) => Array.from(row.cells, (cell) => cell.textContent)),
    );
  expect(responseRows).toEqual([
    ["East", "Agree", "Agree"],
    ["East", "Disagree", "Agree"],
  ]);
  await button(dialog, "Close").click();

  // In the same-respondent view, the two identical 50% rates share one East respondent.
  await page.getByLabel("Compare by group").selectOption("");
  await page.getByText("Filters and chart options", { exact: true }).click();
  await page.getByLabel("Keep a subset").selectOption({ label: "Site" });
  await page.getByLabel("Keep this value").selectOption({ label: "East" });
  await page.getByLabel("What would you like to see?").selectOption("together");
  await button(
    page.getByRole("group", { name: "Chart previews" }),
    "Heatmap",
  ).click();
  const joint = page.locator(
    '#graphic0 [data-pattern-row][data-source="Agree"][data-code="Agree"]',
  );
  await expect(joint).toHaveAttribute("aria-description", /1 of 4/);
  await joint.click();
  await expect(dialog.locator("tbody tr")).toHaveCount(1);
  await expect(dialog.locator("tbody tr td")).toHaveText(["Agree", "Agree"]);
});
