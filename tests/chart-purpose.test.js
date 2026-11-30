import test from "node:test";
import assert from "node:assert/strict";
import { chartPurpose, chartUnitOptions } from "../src/chart-purpose.js";

const survey = { kind: "table", fields: [{ id: "q", type: "multiple" }] };
const interviews = { kind: "text" };

test("a chart's purpose follows the measurement and its denominator", () => {
  const v = { task: "one", x: "q", chart: "bars", measure: "count" };
  assert.equal(chartPurpose(survey, v).id, "amounts");
  assert.equal(
    chartPurpose(survey, { ...v, measure: "percent" }).id,
    "proportions",
  );
  assert.deepEqual(
    chartUnitOptions(survey, v).choices.map(([key]) => key),
    ["count", "percent"],
  );
  assert.equal(chartPurpose(survey, v, "excerpts"), null);
  assert.equal(
    chartPurpose(survey, { task: "two", chart: "scatter" }).id,
    "relationships",
  );
  assert.equal(
    chartPurpose(survey, { task: "one", chart: "box" }).id,
    "distributions",
  );
  const matrix = {
    task: "patterns",
    patternMode: "separate",
    groupBy: "year",
    chart: "grid",
  };
  assert.match(chartPurpose(survey, matrix).question, /Within each group/);
  assert.match(
    chartPurpose(survey, { ...matrix, percentBase: "answer" }).question,
    /recorded group/,
  );
  assert.equal(chartUnitOptions(survey, matrix), null);
});

test("coded interviews describe the counting unit and keep overlap distinct from numerical relationships", () => {
  const v = {
    task: "patterns",
    patternMode: "sources",
    items: ["care", "food"],
    chart: "grid",
  };
  assert.equal(chartPurpose(interviews, v).id, "amounts");
  assert.match(
    chartPurpose(interviews, { ...v, sourceMeasure: "percent" }).question,
    /included passages in each interview/,
  );
  assert.match(
    chartPurpose(interviews, { ...v, sourceMeasure: "themeShare" }).question,
    /passages carrying each theme/,
  );
  assert.match(
    chartPurpose(interviews, {
      ...v,
      groupBy: "shift",
      themeUnit: "interviews",
    }).question,
    /interviews in each group/,
  );
  assert.match(
    chartPurpose(interviews, { ...v, patternMode: "passages" }).question,
    /How many passages contain each combination/,
  );
  assert.match(
    chartPurpose(interviews, {
      ...v,
      patternMode: "interviews",
      groupBy: "site",
    }).question,
    /share of interviews contain each combination/,
  );
  assert.equal(
    chartPurpose(interviews, {
      ...v,
      patternMode: "interviews",
      groupBy: "site",
    }).id,
    "proportions",
  );
  assert.match(
    chartPurpose(
      { ...interviews, openAnswers: {} },
      { ...v, patternMode: "interviews" },
    ).question,
    /written answers/,
  );
});
