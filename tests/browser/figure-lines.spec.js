import { chooseProjectFile } from "./backup-helpers.js";
import { expect, test } from "@playwright/test";
import { selectSurveyQuestions } from "./exploration-helpers.js";

const button = (root, name) => root.getByRole("button", { name, exact: true });

test("choose one line colour, stroke and marker, then override one question and keep its marks in preview, SVG and saved figure", async ({
  page,
}) => {
  await page.goto("/");
  const file = page.waitForEvent("filechooser");
  await button(page, "Upload Qualtrics export").click();
  await (
    await file
  ).setFiles({
    name: "local.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Trust,Safety,Care\nAgree,Disagree,Neither agree nor disagree\nDisagree,Neither agree nor disagree,Agree\nNeither agree nor disagree,Agree,Disagree",
    ),
  });
  await selectSurveyQuestions(page);
  await page
    .getByLabel("What would you like to find out?")
    .selectOption("survey-profile");
  const dialog = page.getByRole("dialog");
  for (const q of ["Trust", "Safety", "Care"])
    await dialog.getByLabel(q, { exact: true }).check();
  await button(dialog, "Preview overlay").click();
  const chart = page.locator("#graphic0");
  const paths = chart.locator("[data-profile-line]");
  await expect(paths).toHaveCount(3);
  const attr = (name) =>
    paths.evaluateAll(
      (els, name) => els.map((e) => e.getAttribute(name)),
      name,
    );
  expect(await attr("stroke-dasharray")).toEqual([null, null, null]);
  expect(new Set(await attr("stroke")).size).toBe(3);
  for (const p of await chart
    .locator("[data-pattern-row] [data-line-symbol]")
    .all())
    await expect(p).toHaveAttribute("data-line-symbol", "circle");
  await button(page, "Fine-tune this figure").click();
  await button(page, "Style and colours").click();
  await dialog
    .getByRole("combobox", { name: "Line colours", exact: true })
    .selectOption("one");
  await dialog
    .getByRole("combobox", { name: "Line type", exact: true })
    .selectOption("dashed");
  await dialog
    .getByRole("combobox", { name: "Point symbol", exact: true })
    .selectOption("diamond");
  await dialog.getByText("Adjust individual lines", { exact: true }).click();
  await dialog
    .getByRole("combobox", { name: "Choose a line", exact: true })
    .selectOption({ label: "Safety" });
  await dialog
    .getByRole("combobox", { name: "Type for this line", exact: true })
    .selectOption("dotted");
  await dialog
    .getByRole("combobox", { name: "Symbol for this line", exact: true })
    .selectOption("square");
  await expect(
    dialog.locator('#style-preview [data-profile-line="Safety"]'),
  ).toHaveAttribute("stroke-dasharray", "2 4");
  await button(dialog, "Apply style").click();
  expect(new Set(await attr("stroke")).size).toBe(1);
  await expect(chart.locator('[data-profile-line="Trust"]')).toHaveAttribute(
    "stroke-dasharray",
    "7 4",
  );
  await expect(chart.locator('[data-profile-line="Safety"]')).toHaveAttribute(
    "stroke-dasharray",
    "2 4",
  );
  await expect(
    chart.locator('[data-field-id="c1"] [data-line-symbol="square"]'),
  ).toHaveCount(3);
  await expect(
    chart.locator('[data-field-id="c0"] [data-line-symbol="diamond"]'),
  ).toHaveCount(3);
  await page.getByLabel("Image format").selectOption("svg");
  const downloaded = page.waitForEvent("download");
  await button(page, "Download figure").click();
  const chunks = [];
  for await (const chunk of await (await downloaded).createReadStream())
    chunks.push(chunk);
  const output = Buffer.concat(chunks).toString();
  expect(output).toContain('data-line-symbol="square"');
  expect(output).toContain('stroke-dasharray="2 4"');
  await button(page, "Save visual").click();
  await dialog.getByLabel("Visual name").fill("Three ratings");
  await button(dialog, "Save to project").click();
  await button(page, "Save and export").click();
  await button(page, "Open visual").click();
  await expect(chart.locator('[data-profile-line="Safety"]')).toHaveAttribute(
    "stroke-dasharray",
    "2 4",
  );
});

test("time lines and cumulative panels draw chosen marks in the large figure and chart thumbnail", async ({
  page,
}) => {
  const { makeTable } = await import("../../src/import.js");
  const { newView } = await import("../../src/analysis.js");
  const { fresh } = await import("../../src/project.js");
  const d = makeTable(
    [
      ["Recorded day", "Rating", "Site"],
      ["2026-01-02", "3", "East"],
      ["2026-01-05", "4", "East"],
      ["2026-01-02", "2", "West"],
      ["2026-01-05", "4", "West"],
    ],
    "Ratings",
  );
  const ids = d.fields.map((f) => f.id);
  d.surveyWorkspace = { stage: "visual", fields: ids, draftFields: ids };
  for (const kind of ["line", "cumulative"]) {
    const v = {
      ...newView(d),
      ...(kind === "line"
        ? { task: "two", x: "c0", y: "c1", z: "c2" }
        : { task: "group", x: "c1", y: "c2" }),
      chart: kind,
      lineAppearance: { colour: "one", pattern: "dotted", symbol: "triangle" },
    };
    const p = {
      ...fresh(),
      active: d.id,
      datasets: [d],
      confirmed: [d.id],
      views: [v, structuredClone(v)],
    };
    await page.goto("/");
    const file = page.waitForEvent("filechooser");
    await chooseProjectFile(page);
    await (
      await file
    ).setFiles({
      name: "appearance.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(p)),
    });
    const chart = page.locator("#graphic0");
    const paths = chart.locator(
      kind === "line" ? "[data-series-line]" : "[data-cumulative-group]",
    );
    await expect(paths).toHaveCount(2);
    expect(
      await paths.evaluateAll((ns) =>
        ns.map((n) => n.getAttribute("stroke-dasharray")),
      ),
    ).toEqual(["2 4", "2 4"]);
    expect(
      await chart.locator('[data-line-symbol="triangle"]').count(),
    ).toBeGreaterThanOrEqual(4);
    const img = page.locator('[data-thumbnail="' + kind + '"] img');
    await expect(img).toBeVisible();
    const svg = decodeURIComponent(
      (await img.getAttribute("src")).split(",")[1],
    );
    expect(svg).toContain('data-line-symbol="triangle"');
    expect(svg).toContain('stroke-dasharray="2 4"');
    if (kind === "cumulative") {
      const topClearance = await page.evaluate((markup) => {
        const preview = new DOMParser().parseFromString(
          markup,
          "image/svg+xml",
        ).documentElement;
        try {
          document.body.append(preview);
          const top = preview.getBoundingClientRect().top;
          return Math.min(
            ...Array.from(
              preview.querySelectorAll("[data-line-symbol]"),
              (mark) => mark.getBoundingClientRect().top - top,
            ),
          );
        } finally {
          preview.remove();
        }
      }, svg);
      expect(topClearance).toBeGreaterThan(0.5);
    }
  }
});
