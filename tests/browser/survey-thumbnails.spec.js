import { expect, test } from "@playwright/test";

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
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Confirm and explore" }).click();
  await page.getByRole("button", { name: "Continue without the bot" }).click();
  await page.locator('[data-act="continue-goal"]').click();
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
async function thumbnail(page, chart) {
  const image = page.locator(`[data-thumbnail="${chart}"] img`);
  await expect(image).toBeVisible();
  return image.evaluate((el) => {
    const xml = decodeURIComponent(el.src.slice(el.src.indexOf(",") + 1));
    const svg = new DOMParser().parseFromString(
      xml,
      "image/svg+xml",
    ).documentElement;
    return {
      frame: svg.getAttribute("viewBox"),
      bars: [...svg.querySelectorAll("rect")].map((r) =>
        Number(r.getAttribute("width")),
      ),
      dots: svg.querySelectorAll("circle").length,
      lines: svg.querySelectorAll("line").length,
      paths: svg.querySelectorAll("path").length,
      text: svg.textContent,
      values: [...svg.querySelectorAll("text")].map((n) => n.textContent),
    };
  });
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
