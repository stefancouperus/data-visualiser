import { test } from "node:test";
import assert from "node:assert/strict";
import { available, adaptChart, chartChoices } from "../src/screens.js";
import { namedSurveyComparison } from "../src/question-matching.js";

const columns = [
  ["time", "Travel time", "number", ["1", "2"]],
  ["length", "Route length", "number", ["3", "4"]],
  ["area", "Area", "category", ["East", "West"]],
  ["mode", "Transport modes", "multiple", ["Bus", "Bike"]],
].map(([id, label, type, levels]) => ({ id, label, type, levels }));
const survey = {
  kind: "table",
  fields: columns,
  rows: [
    { time: "1", length: "3", area: "East" },
    { time: "2", length: "4", area: "West" },
  ],
};

test("survey chart choices match the question and keep earlier figures readable", () => {
  assert.deepEqual(chartChoices(survey, { task: "one", x: "time" }), [
    "hist",
    "box",
    "cumulative",
    "table",
  ]);
  assert.deepEqual(
    chartChoices(survey, { task: "group", x: "time", y: "area" }),
    ["box", "cumulative", "table"],
  );
  const old = { task: "two", x: "time", y: "length", chart: "line" };
  assert.deepEqual(chartChoices(survey, { ...old, task: "group" }), [
    "box",
    "cumulative",
    "scatter",
    "density",
  ]);
  assert.deepEqual(chartChoices(survey, old), ["scatter", "density"]);
  assert.ok(available(survey, old).includes("line"));
  adaptChart(survey, old);
  assert.equal(old.chart, "line");
  const { chart, task } = namedSurveyComparison(
    columns,
    "Compare Travel time by Route length",
  );
  assert.deepEqual([chart, task], ["scatter", "two"]);
  assert.equal(
    namedSurveyComparison(columns, "Compare Travel time by Area").chart,
    "box",
  );
});

test("100% bars appear only where the plotted segments divide the whole", () => {
  const view = {
    task: "patterns",
    patternMode: "separate",
    groupBy: "area",
    items: ["mode"],
  };
  assert.ok(!chartChoices(survey, view).includes("stack"));
  assert.ok(
    chartChoices(survey, { ...view, percentBase: "answer" }).includes("stack"),
  );
  const interviews = { kind: "text", sources: ["A", "B"] };
  const themes = {
    task: "patterns",
    patternMode: "sources",
    items: ["Cost", "Access"],
  };
  assert.deepEqual(chartChoices(interviews, themes), [
    "grid",
    "dots",
    "bars",
    "table",
  ]);
  assert.deepEqual(
    chartChoices(interviews, { ...themes, filter: "source", value: "B" }),
    ["bars", "dots", "table"],
  );
  assert.equal(
    chartChoices(interviews, { ...themes, sourceMeasure: "themeShare" })[0],
    "stack",
  );
});

test("interview maps follow the number of themes and interviews in the current selection", () => {
  const d = {
    kind: "text",
    sources: ["Lee", "Robin"],
    metadata: { Lee: { School: "West" }, Robin: { School: "East" } },
  };
  const v = {
    task: "patterns",
    patternMode: "passages",
    items: ["Teaching", "Library"],
  };
  const maps = (view) =>
    chartChoices(d, view).filter((key) =>
      ["overlap", "sequence"].includes(key),
    );
  assert.deepEqual(maps(v), ["overlap"]);
  assert.deepEqual(maps({ ...v, filter: "School", value: "West" }), [
    "overlap",
    "sequence",
  ]);
  assert.deepEqual(
    maps({ ...v, items: ["Teaching"], filter: "source", value: "Lee" }),
    ["sequence"],
  );
  assert.deepEqual(maps({ ...v, groupBy: "School" }), []);
  assert.deepEqual(maps({ ...v, patternMode: "interviews" }), ["overlap"]);
});
