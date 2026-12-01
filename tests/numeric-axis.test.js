import assert from "node:assert/strict";
import test from "node:test";
import { axisBottom, scaleLinear } from "d3";
import { wholeNumberExtent, numericAxis } from "../src/numeric-axis.js";
import { analyse } from "../src/analysis.js";
import { makeTable } from "../src/import.js";
import { matchesNumericCell } from "../src/survey-numeric-grid.js";

test("whole-number ticks use the plotted range, including a single year, and preserve decimal scales under filtering", () => {
  const axis = () => axisBottom(scaleLinear());
  for (const [extent, expected] of [
    [
      [1, 5],
      [1, 2, 3, 4, 5],
    ],
    [
      [2000, 2001],
      [2000, 2001],
    ],
    [[2026, 2026], [2026]],
    [
      [-1, 1],
      [-1, 0, 1],
    ],
  ]) {
    const result = numericAxis(axis(), 6, extent);
    assert.deepEqual(result.tickValues(), expected);
    assert.deepEqual(expected.map(result.tickFormat()), expected.map(String));
  }
  assert.deepEqual(wholeNumberExtent(["", null, "2", "4"]), [2, 4]);
  assert.equal(wholeNumberExtent(["", null]), undefined);
  const decimals = wholeNumberExtent([1, 2], undefined, {
    levels: ["1", "1.5", "2"],
  });
  assert.equal(decimals, undefined);
  assert.equal(numericAxis(axis(), 5, decimals).tickValues(), null);
});

test("small integer density grids use a cell per score with exactly its matching responses", () => {
  const d = makeTable(
    [
      ["Rating", "Year"],
      ["1", "2024"],
      ["5", "2025"],
      ["5", "2025"],
      ["3", "2024"],
    ],
    "Ratings",
  );
  const view = { task: "two", chart: "density", x: "c0", y: "c1" };
  const { records } = analyse(d, view);
  assert.deepEqual(
    [...new Set(records.map((r) => r.label))],
    ["1", "2", "3", "4", "5"],
  );
  assert.deepEqual([...new Set(records.map((r) => r.group))], ["2025", "2024"]);
  for (const cell of records)
    assert.equal(
      cell.n,
      d.rows.filter((r) => matchesNumericCell(r, view, cell)).length,
    );
});
