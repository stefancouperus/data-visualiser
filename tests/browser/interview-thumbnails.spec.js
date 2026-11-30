import { expect, test } from "@playwright/test";
import { fresh } from "../../src/project.js";
import { corpus } from "../../src/import.js";
import { newView } from "../../src/analysis.js";
import { thumbnail } from "./thumbnail-helpers.js";

test("interview preview cards distinguish mentions, within-group shares and each theme’s contributors", async ({
  page,
}) => {
  const sources = ["Ann", "Bo", "Cal"];
  const codes = ["Timing", "Cost"];
  const data = corpus(
    "Bus access",
    [
      ["Ann", "My fare costs more.", ["Cost"]],
      ["Ann", "I pay more on a late service.", ["Timing", "Cost"]],
      ["Bo", "I change at the bridge.", []],
      ["Cal", "I leave early.", ["Timing"]],
      ["Cal", "I leave before midday.", ["Timing"]],
      ["Cal", "Consent: I agree to the interview.", ["Cost"]],
    ].map(([source, text, codes], i) => ({
      id: "p" + i,
      source,
      text,
      codes,
      reviewed: true,
      codingIncluded: i !== 5,
    })),
    sources,
  );
  data.metadata = {
    Ann: { Area: "East" },
    Bo: { Area: "East" },
    Cal: { Area: "West" },
  };
  data.coding = {
    mode: "deductive",
    book: codes.map((label) => ({ label, definition: "" })),
  };
  data.interviews = {
    source: "Ann",
    done: sources,
    established: true,
    finished: true,
  };
  const view = { ...newView(data), task: "one", chart: "bars", x: "Cost" };
  const project = {
    ...fresh(),
    active: data.id,
    datasets: [data],
    confirmed: [data.id],
    views: [view, { ...view }],
  };
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page
    .getByRole("button", { name: "Open a saved project", exact: true })
    .click();
  await (
    await chooser
  ).setFiles({
    name: "bus.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  const excerpt = await thumbnail(page, "excerpts");
  expect(excerpt.values).toEqual(["2 matching passages"]);
  expect(excerpt.text).not.toContain("My fare");
  const task = page.getByLabel("What would you like to find out?");
  await task.selectOption({ label: "Where do labels overlap?" });
  const mapChooser = page.getByRole("dialog");
  await expect(
    mapChooser.getByRole("checkbox", { name: "Cost", exact: true }),
  ).toBeChecked();
  await mapChooser
    .getByRole("checkbox", { name: "Timing", exact: true })
    .check();
  await mapChooser
    .getByRole("button", { name: "Show preview", exact: true })
    .click();
  await expect(task).toHaveValue("overlap-map");
  await expect(page.locator("#graphic0")).toContainText(
    "Labels in the same passage",
  );
  await task.selectOption({ label: "Follow labels through one interview" });
  await expect(
    mapChooser.getByLabel("Which interview do you want to follow?"),
  ).toHaveValue("");
  await mapChooser.getByRole("button", { name: "Close", exact: true }).click();
  await expect(task).toHaveValue("overlap-map");
  await task.selectOption({ label: "Follow labels through one interview" });
  await mapChooser
    .getByLabel("Which interview do you want to follow?")
    .selectOption("Ann");
  await mapChooser
    .getByRole("button", { name: "Show preview", exact: true })
    .click();
  await expect(task).toHaveValue("sequence-map");
  await expect(page.locator("#graphic0")).toContainText("Labels through Ann");
  await page.getByLabel("Focus on one interview").selectOption("");
  await task.selectOption("one");
  await page
    .getByRole("button", { name: "Compare themes", exact: true })
    .click();
  await page.getByRole("checkbox", { name: "Timing", exact: true }).check();
  await page.getByRole("checkbox", { name: "Cost", exact: true }).check();
  await page.getByLabel("Compare by group").selectOption("Area");
  const table = await thumbnail(page, "table");
  expect(table.values.sort()).toEqual(["0%", "100%", "50%", "50%"]);
  const heat = await thumbnail(page, "grid");
  expect(heat.fills).toHaveLength(4);
  expect(new Set(heat.fills).size).toBe(3);
  await page.getByLabel("Show for each group").selectOption("themeShare");
  const stack = await thumbnail(page, "stack");
  expect(stack.bars).toHaveLength(3);
  expect(stack.bars.reduce((sum, n) => sum + n, 0)).toBeCloseTo(272);
  expect(stack.bars.sort((a, b) => a - b)[0]).toBeCloseTo(136 / 3);
  await page.getByLabel("Compare by group").selectOption("");
  await page
    .getByLabel("What would you like the figure to show?")
    .selectOption("passages");
  const overlap = await thumbnail(page, "overlap");
  expect(overlap.bars).toHaveLength(4);
  expect(overlap.fills[1]).toBe(overlap.fills[2]);
  expect(new Set(overlap.fills).size).toBe(3);
  await expect(page.locator("[data-thumbnail=sequence]")).toHaveCount(0);
  await page.getByLabel("Focus on one interview").selectOption("Ann");
  const sequence = await thumbnail(page, "sequence");
  expect(sequence.bars).toHaveLength(4);
  expect(new Set(sequence.fills).size).toBe(2);
  await page
    .getByRole("button", { name: "Labels through an interview", exact: true })
    .click();
  await expect(page.locator("#graphic0")).toContainText("Ann");
  await expect(page.locator("#graphic0")).not.toContainText("midday");
  await page.getByLabel("Focus on one interview").selectOption("");
  await expect(page.locator("[data-thumbnail=sequence]")).toHaveCount(0);
  await page
    .getByLabel("What would you like the figure to show?")
    .selectOption("interviews");
  await page.locator("button[data-chart=overlap]").click();
  await expect(page.locator("#graphic0")).toContainText(
    "Labels in the same interview",
  );
  await expect(page.locator("#graphic0")).toContainText("1 of 3 interviews");
  await expect(page.locator("button[data-chart=sequence]")).toHaveCount(0);
});
