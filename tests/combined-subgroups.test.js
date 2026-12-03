import assert from "node:assert/strict";
import test from "node:test";
import { analyse } from "../src/analysis.js";
import { combinedAnswerTotals } from "../src/combined-answers.js";
import { makeTable } from "../src/import.js";
import { groupChoices } from "../src/patterns.js";
import { surveySplitReader } from "../src/survey-grouping.js";
import { gapGroups } from "../src/survey-gap.js";
import { researchCatalogue, researchChart } from "../src/research-focus.js";

function example() {
  return makeTable(
    [
      ["First", "Second", "Stage"],
      ["Yes", "No", "1"],
      ["No", "Yes", "2"],
      ["Yes", "Yes", "2"],
      ["No", "No", "3"],
      ["Yes", "", ""],
    ],
    "Responses",
  );
}

const answerGroups = { c2: [{ label: "Early", options: ["1", "2"] }] };

test("box plots and cumulative curves pool subgroups but calculate from original scores", () => {
  const d = makeTable(
    [
      ["Score", "Stage"],
      ["1", "1"],
      ["2", "2"],
      ["9", "2"],
      ["4", "3"],
      ["5", ""],
    ],
    "Scores",
  );
  const view = {
    task: "group",
    x: "c0",
    y: "c1",
    answerGroups: {
      c0: [{ label: "Low", options: ["1", "2"] }],
      c1: answerGroups.c2,
    },
  };
  const box = analyse(d, { ...view, chart: "box" });
  assert.deepEqual(
    box.records.map((r) => [r.group, r.n, r.median]),
    [
      ["Early", 3, 2],
      ["3", 1, 4],
    ],
  );
  const curve = analyse(d, { ...view, chart: "cumulative" });
  assert.deepEqual(
    curve.records.map((r) => [r.group, r.threshold, r.n, r.den]),
    [
      ["Early", 1, 1, 3],
      ["Early", 2, 2, 3],
      ["Early", 9, 3, 3],
      ["3", 4, 1, 1],
    ],
  );
  for (const summary of [box, curve]) {
    assert.match(summary.answerGroupingNote, /For “Stage”.*Early/);
    assert.doesNotMatch(summary.answerGroupingNote, /Low/);
  }
});

test("a combined question used to split an outcome has the same totals in figures, evidence and chat", () => {
  const d = example();
  const view = { task: "group", x: "c0", y: "c2", answerGroups };
  assert.deepEqual(gapGroups(d, view), ["Early", "3"]);
  for (const chart of [
    "bars",
    "dots",
    "small",
    "table",
    "grid",
    "stack",
    "gap",
  ]) {
    const v = { ...view, chart, measure: "percent" };
    const a = analyse(d, v);
    assert.match(a.answerGroupingNote, /For “Stage”.*Early.*“1” and “2”/);
    const yes = a.records.find((r) => r.group === "Early" && r.label === "Yes");
    assert.deepEqual([yes.n, yes.den], [2, 3]);
    const read = surveySplitReader(d, v);
    assert.deepEqual(d.rows.map(read), ["Early", "Early", "Early", "3", ""]);
    const bot = combinedAnswerTotals(
      d,
      v,
      [{ field: "c0", answers: ["Yes"] }],
      true,
    );
    assert.deepEqual(
      bot.results.map((r) => [r.group, r.n, r.den]),
      [
        ["Early", 2, 3],
        ["3", 0, 1],
      ],
    );
  }
  const filtered = analyse(d, {
    ...view,
    chart: "grid",
    filter: "c2",
    value: "2",
  });
  assert.deepEqual(
    filtered.records.map((r) => [r.group, r.den]),
    [
      ["Early", 2],
      ["Early", 2],
    ],
  );
});

test("a split alone can be combined in an overlay and in same-person combinations", () => {
  const d = example();
  const view = {
    task: "patterns",
    items: ["c0", "c1"],
    groupBy: "c2",
    answerGroups,
  };
  for (const [patternMode, chart] of [
    ["separate", "profile"],
    ["together", "bars"],
  ]) {
    const v = { ...view, patternMode, chart };
    const a = analyse(d, v);
    assert.deepEqual(
      a.groupSizes.map((g) => [g.group, g.selected]),
      [
        ["Early", 3],
        ["3", 1],
      ],
    );
    assert.equal(a.records.find((r) => r.groupValue === "Early").den, 3);
    assert.deepEqual(d.rows.map(surveySplitReader(d, v)), [
      "Early",
      "Early",
      "Early",
      "3",
      "",
    ]);
  }
  const catalogue = researchCatalogue(
    d,
    { ...view, task: "one", x: "c2" },
    "",
    "",
    false,
  );
  const proposal = researchChart(
    { items: ["c2"], explanation: "Compare stages." },
    catalogue,
  );
  assert.equal(proposal.chart, "bars");
});

test("manual categories override automatic bands and can shorten a long split question", () => {
  const scores = Array.from({ length: 32 }, (_, i) => String(i));
  const d = makeTable(
    [["Choice", "Score"], ...scores.map((s) => ["Yes", s])],
    "Ratings",
  );
  const view = {
    task: "patterns",
    patternMode: "separate",
    items: ["c0"],
    groupBy: "c1",
    chart: "grid",
    answerGroups: {
      c1: [
        { label: "Lower", options: scores.slice(0, 16) },
        { label: "Upper", options: scores.slice(16) },
      ],
    },
  };
  const a = analyse(d, view);
  assert.doesNotMatch(a.note, /ranges based on the full data/);
  assert.deepEqual(
    a.groupSizes.map((g) => [g.group, g.selected]),
    [
      ["Lower", 16],
      ["Upper", 16],
    ],
  );
  d.fields[1].type = "category";
  assert.deepEqual(groupChoices(d, ["c0"]), []);
  assert.deepEqual(groupChoices(d, ["c0"], { ...view, groupBy: "" }), [
    ["c1", "Score"],
  ]);
});
