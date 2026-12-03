import { expect, test } from "@playwright/test";
import { thumbnail } from "./thumbnail-helpers.js";
import { readFile } from "node:fs/promises";

async function openQuestion(page, values, { grouped = false } = {}) {
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Upload Qualtrics export" }).click();
  await (
    await chooser
  ).setFiles({
    name: "records.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      [
        "Recorded answer,Group",
        ...values.map((v, i) => v + "," + (i % 2 ? "One" : "Two")),
      ].join("\n"),
    ),
  });
  await page
    .getByRole("checkbox", { name: "Recorded answer", exact: true })
    .check();
  if (grouped) {
    await page.getByRole("checkbox", { name: "Group", exact: true }).check();
    await page
      .getByRole("button", { name: "Set role for Group", exact: true })
      .click();
    await page.getByRole("checkbox", { name: /Grouping/ }).check();
    await page.getByRole("button", { name: "Save roles" }).click();
  }
  await page.getByRole("button", { name: "Preview charts" }).click();
}
test("chart thumbnails use real values, bounded rows and a visible disclosure for a partial view", async ({
  page,
}) => {
  const labels = [
    "Alpha",
    "Beta",
    "Gamma",
    "Delta",
    "Epsilon",
    "Zeta",
    "Eta",
    "Theta",
    "Iota",
  ];
  await openQuestion(page, [...labels, "Alpha", "Alpha"]);
  const bars = await thumbnail(page, "bars");
  expect(bars.frame).toBe("0 0 144 54");
  expect(bars.bars).toHaveLength(7);
  expect(Math.max(...bars.bars) / Math.min(...bars.bars)).toBeCloseTo(3);
  await expect(page.locator('[data-thumbnail="bars"]')).toContainText(
    "First 7 of 9 rows",
  );
  const dots = await thumbnail(page, "dots");
  expect(dots.dots).toBe(7);
  expect(dots.bars).toHaveLength(0);
  const table = await thumbnail(page, "table");
  expect(table.text).toContain("Alpha");
  expect(table.text).toContain("3");
  await expect(page.locator('[data-thumbnail="table"]')).toContainText(
    "First 4 of 9 rows",
  );
  const stack = await thumbnail(page, "stack");
  expect(stack.bars).toHaveLength(9);
  expect(stack.bars.reduce((sum, x) => sum + x, 0)).toBeCloseTo(136);
});
test("grouped table and heatmap miniatures preserve the answer distribution within each group", async ({
  page,
}) => {
  await openQuestion(page, ["Yes", "Yes", "Yes", "No"], { grouped: true });
  const table = await thumbnail(page, "table");
  expect(table.values.sort()).toEqual(["0%", "100%", "50%", "50%"]);
  const heat = await thumbnail(page, "grid");
  expect(heat.bars).toHaveLength(4);
  const stack = await thumbnail(page, "stack");
  expect(stack.bars).toHaveLength(3);
  expect(stack.bars.reduce((a, b) => a + b, 0)).toBeCloseTo(2 * 136);
});
test("a numerical question has genuine histogram, box and cumulative miniatures", async ({
  page,
}) => {
  await openQuestion(page, [3, 5, 5, 7, 11, 12, 15, 19, 21, 30, 41]);
  const histogram = await thumbnail(page, "hist");
  expect(histogram.bars.length).toBeGreaterThan(2);
  const box = await thumbnail(page, "box");
  expect(box.bars).toHaveLength(1);
  expect(box.lines).toBe(4);
  const cumulative = await thumbnail(page, "cumulative");
  expect(cumulative.paths).toBe(1);
});

test("combined scores stay in the histogram across charts, Fine-tune and export", async ({ page }) => {
  await openQuestion(page, [1, 2, 2, 3, 4, 5, 5]);
  const histogram = page.locator('[data-chart="hist"]');
  await histogram.click();
  const combine = page.getByRole("button", { name: "Combine answer options" });
  await combine.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(histogram).toHaveAttribute("aria-pressed", "true");
  await combine.click();
  for (const name of ["4", "5"])
    await dialog.getByRole("checkbox", { name, exact: true }).check();
  await dialog.getByLabel("Name for these answers").fill("High scores");
  const apply = dialog.getByRole("button", { name: "Apply combinations" });
  await apply.click();
  const combined = page.locator('#graphic0 [data-code="High scores"]').first();
  await expect(histogram).toHaveAttribute("aria-pressed", "true");
  await expect(histogram).not.toContainText("Original scores");
  expect((await thumbnail(page, "hist")).bars).toHaveLength(4);
  await expect(combined).toBeVisible();
  await combined.click();
  await expect(dialog).toContainText("3 records in selection");
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.locator('[data-chart="bars"]').click();
  await histogram.click();
  await expect(combined).toBeVisible();
  await page.getByRole("button", { name: "Fine-tune this figure" }).click();
  await page.reload();
  await expect(combined).toBeVisible();
  await page.getByLabel("Image format").selectOption("svg");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download figure" }).click();
  const svg = await readFile(await (await download).path(), "utf8");
  expect(svg).toContain("High scores");
  expect(svg).toContain("per unit on the score scale");
  await page.getByRole("button", { name: "Undo answer grouping" }).click();
  await expect(combined).toHaveCount(0);
  await expect(combine).toBeVisible();
});

test("a combination that skips an intervening answer stays available as a category", async ({page}) => {
  await openQuestion(page, [1, 2, 3, 4, 5]);
  await page.getByRole("button", { name: "Combine answer options" }).click();
  const dialog = page.getByRole("dialog");
  for (const name of ["1", "5"])
    await dialog.getByRole("checkbox", { name, exact: true }).check();
  await dialog.getByLabel("Name for these answers").fill("Either extreme");
  await dialog.getByRole("button", { name: "Apply combinations" }).click();
  await expect(page.locator('[data-chart="bars"]')).toHaveAttribute("aria-pressed", "true");
  const hist = page.locator('[data-chart="hist"]');
  await expect(hist).toContainText("Original scores");
  await hist.click();
  await expect(page.locator("#graphic0")).not.toContainText("Either extreme");
  await page.getByRole("button", {name:"Show combined answers"}).click();
  await expect(page.locator("#graphic0")).toContainText("Either extreme");
});

test("whole-score histogram ticks centre on their bars in the preview and downloaded SVG", async ({
  page,
}) => {
  await openQuestion(page, [1, 2, 2, 4, 5, 5, 5]);
  await page.locator('[data-chart="hist"]').click();
  const expected = [
    "1 · 1 of 7",
    "2 · 2 of 7",
    "3 · 0 of 7",
    "4 · 1 of 7",
    "5 · 3 of 7",
  ];
  async function checkGeometry(svg) {
    const data = await svg.evaluate((node) => {
      const bars = [...node.querySelectorAll("rect")].filter((r) =>
        r.querySelector("title"),
      );
      const ticks = [...node.querySelectorAll(".tick")].filter((g) =>
        g.querySelector("line[y2]"),
      );
      return {
        titles: bars.map((b) => b.querySelector("title").textContent),
        labels: ticks.map((t) => t.querySelector("text").textContent),
        offsets: ticks.map((tick, i) => {
          const label = tick.querySelector("text").getBoundingClientRect();
          const bar = bars[i].getBoundingClientRect();
          return Math.abs(label.x + label.width / 2 - bar.x - bar.width / 2);
        }),
      };
    });
    expect(data.titles).toEqual(expected);
    expect(data.labels).toEqual(["1", "2", "3", "4", "5"]);
    for (const offset of data.offsets) expect(offset).toBeLessThan(1);
  }
  await checkGeometry(page.locator("#graphic0 svg"));
  const mini = await thumbnail(page, "hist");
  expect(mini.bars).toHaveLength(5);
  await page.getByRole("button", { name: "Save and export" }).click();
  await page.getByLabel("Image format").selectOption("svg");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download figure" }).click();
  const bytes = await readFile(await (await download).path(), "utf8");
  const copy = await page.context().newPage();
  await copy.setContent(bytes);
  await checkGeometry(copy.locator("svg").last());
});
