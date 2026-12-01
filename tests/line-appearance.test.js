import { test } from "node:test";
import assert from "node:assert/strict";
import { makeTable } from "../src/import.js";
import { newView } from "../src/analysis.js";
import { lineEncoding, lineSeries } from "../src/line-appearance.js";

const palette = ["#123456", "#274555", "#615577"];
const questionNames = ["Safety", "Trust", "Care"];
const analysis = {
  surveyProfile: { ordered: true, groupSeries: false },
  selectedLabels: questionNames,
  records: questionNames.map((question, i) => ({ question, fieldId: "f" + i })),
};
test("new overlays use common lines and symbols, and saved overlays without appearance settings retain their original marks", () => {
  const fresh = newView(makeTable([["A"], ["Yes"]], "Ratings"));
  const v = { ...fresh, chart: "profile" };
  const current = questionNames.map(lineEncoding(analysis, v, palette));
  assert.deepEqual(
    current.map((r) => r.dash),
    [null, null, null],
  );
  assert.deepEqual(
    current.map((r) => r.marker),
    ["circle", "circle", "circle"],
  );
  assert.deepEqual(
    current.map((r) => r.colour),
    palette,
  );
  delete v.lineAppearance;
  const old = questionNames.map(lineEncoding(analysis, v, palette));
  assert.deepEqual(
    old.map((r) => r.marker),
    ["circle", "diamond", "square"],
  );
  assert.equal(new Set(old.map((r) => r.dash)).size, 3);
});

test("manual encodings are independent and follow field identity after reordering or renaming", () => {
  const v = {
    chart: "profile",
    lineAppearance: { colour: "one", pattern: "dotted", symbol: "diamond" },
  };
  const key = lineSeries(analysis, v)[1].key;
  v.lineAppearance.overrides = [{ key, pattern: "solid", colour: 2 }];
  const changed = {
    ...analysis,
    selectedLabels: ["Belonging", "Care", "Safety"],
    records: [
      { question: "Belonging", fieldId: "f1" },
      { question: "Care", fieldId: "f2" },
      { question: "Safety", fieldId: "f0" },
    ],
  };
  const rendered = changed.selectedLabels.map(
    lineEncoding(changed, v, palette),
  );
  assert.deepEqual(
    rendered.map((r) => r.colour),
    [palette[2], palette[0], palette[0]],
  );
  assert.deepEqual(
    rendered.map((r) => r.dash),
    [null, "2 4", "2 4"],
  );
  assert.deepEqual(
    rendered.map((r) => r.marker),
    ["diamond", "diamond", "diamond"],
  );
});

test("cumulative and date series can share or override markers, and unordered answers always keep visible points", () => {
  const cumulative = { records: [{ group: "East" }, { group: "West" }] };
  const v = {
    chart: "cumulative",
    y: "region",
    lineAppearance: { pattern: "dashdot", symbol: "square", colour: "one" },
  };
  assert.deepEqual(lineEncoding(cumulative, v, palette)("East", 0), {
    dash: "8 3 2 3",
    marker: "square",
    colour: palette[0],
  });
  const time = { points: [{ g: "East" }, { g: "West" }] };
  assert.deepEqual(
    lineEncoding(
      time,
      { ...v, chart: "line", z: "region" },
      palette,
    )("West", 1),
    { dash: "8 3 2 3", marker: "square", colour: palette[0] },
  );
  const unordered = {
    ...analysis,
    surveyProfile: { ordered: false, groupSeries: false },
  };
  assert.equal(
    lineEncoding(
      unordered,
      { chart: "profile", lineAppearance: { symbol: "none" } },
      palette,
    )("Care", 1).marker,
    "circle",
  );
});
