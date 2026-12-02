import assert from "node:assert/strict";
import test from "node:test";
import { analyse } from "../src/analysis.js";
import { galleryAnalyses } from "../src/figure-previews.js";
import { makeTable } from "../src/import.js";
import { chartChoices } from "../src/screens.js";

const table = makeTable(
  [
    ["Q1", "Q2", "Group", "Score", "Second score"],
    ["Agree", "Strongly agree", "A", "1", "2"],
    ["Strongly agree", "Disagree", "B", "3", "2"],
    ["Disagree", "Agree", "A", "2", "4"],
    ["", "Strongly agree", "B", "1", "3"],
    ["Agree", "", "B", "4", "1"],
  ],
  "Synthetic survey",
);
const grouped = [{ label: "Support", options: ["Agree", "Strongly agree"] }];
const view = {
  x: "c0",
  y: "c2",
  measure: "count",
  answerGroups: { c0: grouped, c1: grouped },
};

test("thumbnail summaries match independent analyses for counts, percentages, joint answers and paired scores", () => {
  for (const settings of [
    { task: "one", chart: "bars" },
    { task: "group", chart: "stack" },
    {
      task: "group",
      chart: "dots",
      measure: "percent",
      filter: "c1",
      value: "Agree",
    },
    {
      task: "patterns",
      items: ["c0", "c1"],
      patternMode: "together",
      chart: "grid",
    },
    {
      task: "patterns",
      items: ["c0", "c1"],
      patternMode: "separate",
      chart: "bars",
    },
    {
      task: "patterns",
      items: ["c0", "c1"],
      patternMode: "separate",
      chart: "profile",
      groupBy: "c2",
    },
    {
      task: "patterns",
      items: ["c0", "c1"],
      patternMode: "separate",
      chart: "grid",
      groupBy: "c2",
      percentBase: "answer",
    },
    { task: "two", x: "c3", y: "c4", chart: "scatter" },
  ]) {
    const v = { ...view, ...settings };
    const selected = analyse(table, v);
    const calculate = galleryAnalyses(
      "table",
      v,
      (alternative) => analyse(table, alternative),
      selected,
    );
    assert.equal(calculate(v), selected);
    for (const chart of chartChoices(table, v)) {
      const alternative = { ...v, chart };
      assert.deepEqual(
        calculate(alternative),
        analyse(table, alternative),
        chart,
      );
    }
  }
});

test("a grouped gallery calculates equivalent thumbnails once and starts afresh for a new selection", () => {
  const focused = {
    ...view,
    task: "patterns",
    items: ["c0", "c1"],
    patternMode: "separate",
    chart: "profile",
    groupBy: "c2",
  };
  for (const value of ["A", "B"]) {
    const v = { ...focused, filter: "c2", value };
    let runs = 0;
    const calculate = galleryAnalyses(
      "table",
      v,
      (alternative) => {
        runs++;
        return analyse(table, alternative);
      },
      analyse(table, v),
    );
    const cards = chartChoices(table, v);
    assert.equal(cards.length, 6);
    for (const chart of cards) {
      const result = calculate({ ...v, chart });
      assert.equal(result.groupSizes[0].group, value);
    }
    // The full-size profile is reused. Counts are identical for the heatmap,
    // dots, bars and table. The stack has its own eligibility checks.
    assert.equal(runs, 2);
  }
});
