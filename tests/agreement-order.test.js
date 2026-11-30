import test from "node:test";
import assert from "node:assert/strict";
import { makeTable } from "../src/import.js";
import { patternSummary } from "../src/patterns.js";
import { applyAnswerLabels } from "../src/survey-labels.js";

test("new surveys show recognised agreement levels in scale order without changing the original answers", () => {
  const observed = [
    "Neither agree nor disagree",
    "Strongly agree",
    "Agree",
    "Disagree",
    "Strongly disagree",
  ];
  const dutch = [
    "Neutraal",
    "Helemaal mee eens",
    "Mee eens",
    "Mee oneens",
    "Helemaal mee oneens",
  ];
  const nominal = ["Left", "Right", "Neutral", "Undecided", "Other"];
  const table = makeTable(
    [
      ["English", "Dutch", "Orientation", "Group"],
      ...observed.map((answer, i) => [answer, dutch[i], nominal[i], "A"]),
    ],
    "Survey",
  );
  const en = [
    "Strongly disagree",
    "Disagree",
    "Neither agree nor disagree",
    "Agree",
    "Strongly agree",
  ];
  const nl = [
    "Helemaal mee oneens",
    "Mee oneens",
    "Neutraal",
    "Mee eens",
    "Helemaal mee eens",
  ];
  assert.deepEqual(table.fields[0].levels, en);
  assert.deepEqual(table.fields[1].levels, nl);
  assert.deepEqual(table.fields[2].levels, nominal);
  assert.deepEqual(
    table.rows.map((r) => r.c0),
    observed,
  );
  const heatmapLabels = () =>
    patternSummary(table, {
      task: "patterns",
      patternMode: "separate",
      groupBy: "c3",
      items: ["c0"],
      chart: "grid",
    }).records.map((r) => r.label);
  assert.deepEqual(heatmapLabels(), en);
  // An existing field order, including one set in Check, is used at face value.
  table.fields[0].levels = [...observed];
  assert.deepEqual(heatmapLabels(), observed);
  const questionnaireOrder = [...en].reverse();
  assert.equal(
    applyAnswerLabels(
      table,
      table.fields[0],
      questionnaireOrder.map((label, i) => [String(i), label]),
    ),
    true,
  );
  assert.deepEqual(heatmapLabels(), questionnaireOrder);
});
