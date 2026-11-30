import test from "node:test";
import assert from "node:assert/strict";
import { makeTable } from "../src/import.js";
import { analyse } from "../src/analysis.js";
import { chartChoices } from "../src/screens.js";
import { chartPurpose } from "../src/chart-purpose.js";
import { namedChartRequest } from "../src/question-matching.js";
import { extraSurveyPatternCharts } from "../src/patterns.js";
import { matchesNumericCell } from "../src/survey-numeric-grid.js";

const data = makeTable(
  [
    ["Bus", "Train", "Area", "Minutes"],
    ["Often", "Rarely", "East", "2"],
    ["Often", "Rarely", "East", "2"],
    ["Rarely", "Often", "West", "4"],
    ["Often", "", "East", "5"],
    ["", "Rarely", "West", ""],
  ],
  "Transport",
);
const view = {
  task: "patterns",
  patternMode: "together",
  chart: "grid",
  items: ["c0", "c1"],
  groupBy: "",
};

test("two-question heatmap counts complete pairs once and includes unobserved combinations", () => {
  assert.ok(chartChoices(data, view).includes("grid"));
  const summary = analyse(data, view);
  assert.deepEqual(summary.matrixAxes, ["Bus", "Train"]);
  assert.equal(summary.records.length, 4);
  const values = summary.records.map((r) => {
    assert.equal(r.den, 3);
    const matching = data.rows.filter(
      (row) => row.c0 === r.keyParts[0][0] && row.c1 === r.keyParts[1][0],
    );
    assert.equal(r.n, matching.length);
    return r.n;
  });
  assert.deepEqual(values.sort(), [0, 0, 1, 2]);
  assert.deepEqual(
    extraSurveyPatternCharts(data, { ...view, groupBy: "c2" }),
    [],
  );
  assert.deepEqual(
    extraSurveyPatternCharts(data, { ...view, items: ["c0", "c1", "c2"] }),
    [],
  );
});

test("overall response-scale comparison checks common categories and uses each item's own denominator", () => {
  const survey = structuredClone(data);
  const separate = {
    ...view,
    patternMode: "separate",
    filter: "c2",
    value: "East",
  };
  assert.deepEqual(extraSurveyPatternCharts(survey, separate), [
    "grid",
    "stack",
  ]);
  const cells = analyse(survey, separate).records;
  assert.equal(
    cells.find((r) => r.fieldId === "c0" && r.label === "Often").den,
    3,
  );
  assert.equal(
    cells.find((r) => r.fieldId === "c1" && r.label === "Rarely").den,
    2,
  );
  survey.fields[0].type = "multiple";
  assert.deepEqual(extraSurveyPatternCharts(survey, separate), ["grid"]);
  assert.deepEqual(extraSurveyPatternCharts(survey, view), []);
  survey.fields[0].levels.push("Daily");
  assert.deepEqual(extraSurveyPatternCharts(survey, separate), []);
});

test("cumulative shares include ties, honour filters and group denominators, and carry no missing values", () => {
  const numeric = { task: "group", x: "c3", y: "c2", chart: "cumulative" };
  assert.equal(chartPurpose(data, numeric).id, "distributions");
  assert.equal(
    namedChartRequest("Could you draw a cumulative percentage chart?"),
    "cumulative",
  );
  assert.deepEqual(
    analyse(data, numeric).records.map((r) => [
      r.group,
      r.threshold,
      r.n,
      r.den,
    ]),
    [
      ["East", 2, 2, 3],
      ["East", 5, 3, 3],
      ["West", 4, 1, 1],
    ],
  );
  const filtered = analyse(data, { ...numeric, filter: "c2", value: "West" });
  assert.equal(filtered.records[0].value, 100);
  assert.match(filtered.note, /1 of 2 selected/);
  const withMissingGroup = {
    ...data,
    rows: [...data.rows, { c2: "South", c3: "" }],
  };
  assert.match(
    analyse(withMissingGroup, numeric).note,
    /No numerical answers in South/,
  );
  assert.equal(
    analyse(data, { ...numeric, task: "one", y: "" }).records.at(-1).n,
    4,
  );
  assert.throws(() => analyse(data, { ...numeric, x: "c0" }), /numerical/);
});

test("density cells divide numerical pairs once, including ties, negative values, internal cuts and extremes", () => {
  for (const pairs of [
    [
      [-2, 5],
      [-1, 5],
      [0, 6],
      [1, 7],
      [1, 7],
      [2, 8],
      ["", 4],
      ["junk", 6],
    ],
    [
      [0, 3],
      [0, 3],
      [0, 3],
    ],
    [
      [0.09, 1.26],
      [0.51, 1.75],
      [0.73, 1.81],
      [1.12, 2.23],
      [1.36, 2.41],
    ],
  ]) {
    const d = makeTable(
      [["First", "Second"], ...pairs.map((p) => p.map(String))],
      "Scores",
    );
    for (const f of d.fields) f.type = "number";
    const v = { task: "two", chart: "density", x: "c0", y: "c1" };
    assert.ok(chartChoices(d, v).includes("density"));
    assert.ok(!chartChoices(d, { ...v, z: "other" }).includes("density"));
    assert.equal(
      namedChartRequest("Draw a response density heatmap"),
      "density",
    );
    const a = analyse(d, v);
    for (const axis of ["xRange", "yRange"]) {
      const reference = a.records[0][axis].end - a.records[0][axis].start;
      assert.ok(
        a.records.every(
          (cell) =>
            Math.abs(cell[axis].end - cell[axis].start - reference) < 1e-10,
        ),
      );
    }
    const assigned = d.rows.map(
      (r) => a.records.filter((cell) => matchesNumericCell(r, v, cell)).length,
    );
    assert.deepEqual(
      assigned,
      pairs.map((p) =>
        p.every((n) => n !== "" && Number.isFinite(Number(n))) ? 1 : 0,
      ),
    );
    for (const cell of a.records) {
      assert.equal(
        cell.n,
        d.rows.filter((r) => matchesNumericCell(r, v, cell)).length,
      );
      assert.equal(
        cell.den,
        assigned.reduce((n, v) => n + v, 0),
      );
    }
    assert.deepEqual(a.matrixAxes, ["Second", "First"]);
  }
});
