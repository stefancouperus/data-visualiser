import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { selectSurveyQuestions } from "./exploration-helpers.js";

const sites = ["North", "South", "West"];
const button = (page, name) => page.getByRole("button", { name, exact: true });

async function openSurvey(page) {
  const rows = [
    "StartDate,EndDate,Q1,Q2,Q3,Q4",
    "Start Date,End Date,Birth year,Location,Score,Recorded day",
  ];
  for (let i = 0; i < 21; i++) {
    const level = i % 3;
    rows.push(
      [
        "2026",
        "2026",
        2000 + level,
        sites[Math.floor(i / 3) % 3],
        10 + Math.floor(i / 3) + level,
        "2026-04-0" + (1 + level),
      ].join(","),
    );
  }
  await page.goto("/");
  const file = page.waitForEvent("filechooser");
  await button(page, "Upload Qualtrics export").click();
  await (
    await file
  ).setFiles({
    name: "placement.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(rows.join("\n")),
  });
  await selectSurveyQuestions(page);
  const panel = page.locator('[data-panel="0"]');
  return {
    key: (name) => panel.locator('[data-key="' + name + '"]'),
    predictor: (id) => panel.locator('[data-predictor="' + id + '"]'),
    chart: (name) => panel.locator('[data-chart="' + name + '"]'),
    svg: page.locator("#graphic0 svg"),
  };
}

// Read the rendered coordinates, including when a point is a translated SVG symbol.
function geometry(svg) {
  const x = svg.querySelector(
    "g[transform^='translate(0,']:has(> path.domain)",
  );
  const frame = x.querySelector("path.domain").getBBox();
  const markers = Array.from(
    svg.querySelectorAll(
      "circle:has(> title), rect:has(> title), path:has(> title)",
    ),
    (node) => {
      const box = node.getBBox();
      return (
        box.x +
        box.width / 2 +
        (node.transform.baseVal.consolidate()?.matrix.e || 0)
      );
    },
  );
  const extent = markers.slice();
  for (const path of svg.querySelectorAll("path[data-series-line]")) {
    extent.push(
      path.getPointAtLength(0).x,
      path.getPointAtLength(path.getTotalLength()).x,
    );
  }
  return {
    clearanceLeft: Math.min(...extent) - frame.x,
    clearanceRight: frame.x + frame.width - Math.max(...extent),
    ticks: Array.from(x.querySelectorAll(".tick"), (g) => ({
      value: g.textContent,
      x: g.transform.baseVal.consolidate().matrix.e,
    })),
    markers,
    intervals: Array.from(svg.querySelectorAll("line[x1][x2][y1][y2]"))
      .filter((line) => line.getAttribute("x1") === line.getAttribute("x2"))
      .map((line) => Number(line.getAttribute("x1"))),
  };
}

function expectClear(plot) {
  expect(plot.clearanceLeft).toBeGreaterThan(4);
  expect(plot.clearanceRight).toBeGreaterThan(4);
}

function expectCategories(plot, names) {
  expectClear(plot);
  expect(plot.ticks.map((tick) => tick.value)).toEqual(names);
  expect(plot.markers).toHaveLength(names.length);
  expect(plot.intervals).toHaveLength(names.length);
  for (const [i, tick] of plot.ticks.entries()) {
    expect(Math.abs(plot.markers[i] - tick.x)).toBeLessThan(0.55);
    expect(Math.abs(plot.intervals[i] - tick.x)).toBeLessThan(0.55);
  }
}

test("fitted category estimates and intervals stay centred on their ticks in preview, fine-tuning and SVG", async ({
  page,
}) => {
  const { key, predictor, svg } = await openSurvey(page);
  await key("task").selectOption("model");
  await key("outcome").selectOption("c4");
  await predictor("c3").check();
  await expect(svg).toContainText("Linear regression");
  expectCategories(await svg.evaluate(geometry), sites);
  await button(page, "Fine-tune this figure").click();
  await button(page, "Edit visual").click();
  const editor = page.getByRole("dialog", { name: "Edit visual" });
  await editor.getByText("Edit labels and order").click();
  const categories = editor.getByRole("group", {
    name: "Categories on the horizontal axis",
  });
  await categories.getByLabel("Choose a label").selectOption("North");
  await categories
    .getByLabel("Display this label as")
    .fill("Northern district");
  await button(categories, "Move down").click();
  await button(editor, "Apply to visual").click();
  const editedNames = ["South", "Northern district", "West"];
  expectCategories(await svg.evaluate(geometry), editedNames);
  await page.getByLabel("Image format").selectOption("svg");
  const download = page.waitForEvent("download");
  await button(page, "Download figure").click();
  const xml = await readFile(await (await download).path(), "utf8");
  const exported = await page.evaluateHandle((contents) => {
    const doc = new DOMParser().parseFromString(contents, "image/svg+xml");
    const element = document.importNode(doc.documentElement, true);
    document.body.append(element);
    return element;
  }, xml);
  expectCategories(await exported.evaluate(geometry), editedNames);
});

test("year predictors, scatter points and dated series retain their domain and stay clear of both edges", async ({
  page,
}) => {
  const { key, predictor, chart, svg } = await openSurvey(page);
  await key("task").selectOption("model");
  await key("outcome").selectOption("c4");
  await predictor("c2").check();
  await expect(svg).toContainText("Linear regression");
  const years = ["2000", "2001", "2002"];
  const model = await svg.evaluate(geometry);
  expect(model.ticks.map((t) => t.value)).toEqual(years);
  expectClear(model);
  await key("task").selectOption("two");
  await key("x").selectOption("c2");
  await key("y").selectOption("c4");
  await chart("scatter").click();
  const scatter = await svg.evaluate(geometry);
  expect(scatter.markers).toHaveLength(21);
  expect(scatter.ticks.map((t) => t.value)).toEqual(years);
  expectClear(scatter);
  await key("x").selectOption("c5");
  await chart("line").click();
  await expect(svg.locator("[data-series-line]")).toHaveCount(1);
  const line = await svg.evaluate(geometry);
  expectClear(line);
  expect(line.ticks.map((t) => t.value)).toEqual([
    "2026-04-01",
    "2026-04-02",
    "2026-04-03",
  ]);
});
