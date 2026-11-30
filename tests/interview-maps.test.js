import test from "node:test";
import assert from "node:assert/strict";
import { analyse } from "../src/analysis.js";
import { includedInterview } from "../src/coding-passages.js";
import { originalPassages } from "../src/transcript-index.js";
import { mapEvidence } from "../src/interview-maps.js";
import { restoreInterviewFigures } from "../src/interview-figures.js";

const alpha = "Local › Access",
  beta = "National › Access";
const passage = (source, id, text, codes = [], extra = {}) => ({
  source,
  id,
  text,
  codes,
  reviewed: true,
  codingIncluded: true,
  ...extra,
});
function data() {
  return {
    id: "interviews",
    kind: "text",
    name: "Collection",
    sources: ["A", "B"],
    metadata: { A: { Place: "West" }, B: { Place: "East" } },
    interviews: { established: true },
    coding: { book: [alpha, beta].map((label) => ({ label })) },
    passages: [
      passage("A", "question", "Opening question", [alpha, beta], {
        codingIncluded: false,
      }),
      passage("A", "a1", "First answer.", [alpha]),
      passage("A", "q1", "answer", [beta], { parent: "a1", start: 6 }),
      passage("A", "q2", "First", [alpha], { parent: "a1", start: 0 }),
      passage("A", "a2", "Another answer.", [beta]),
      passage("A", "a3", "Uncoded.", []),
      passage("B", "b1", "Third answer.", [beta]),
    ],
  };
}
const spec = {
  task: "patterns",
  patternMode: "passages",
  items: [alpha, beta],
  chart: "overlap",
};
const cell = (result, row, col) =>
  result.records.find((c) => c.group === row && c.label === col);

test("overlap counts original answers once, includes extra codes, retains zeroes and opens the exact supporting passages", () => {
  const d = data(),
    v = { ...spec },
    a = analyse(d, v);
  assert.equal(a.n, 4);
  assert.equal(cell(a, alpha, alpha).n, 1);
  assert.equal(cell(a, alpha, beta).n, 1);
  assert.equal(cell(a, beta, alpha).n, 1);
  assert.equal(cell(a, beta, beta).n, 3);
  const included = includedInterview(d),
    originals = { ...included, passages: originalPassages(included.passages) };
  assert.deepEqual(
    mapEvidence(originals, v, cell(a, alpha, beta)).passages.map((p) => p.id),
    ["a1"],
  );
  const b = analyse(d, { ...v, filter: "Place", value: "East" });
  assert.equal(cell(b, alpha, beta).n, 0);
  assert.equal(cell(b, alpha, beta).den, 1);
  assert.throws(() => analyse(d, { ...spec, items: [alpha] }), /two themes/);
});
test("sequence follows included original answers in one interview, with complete evidence for bounded consecutive ranges", () => {
  const d = data();
  assert.throws(
    () => analyse(d, { ...spec, chart: "sequence" }),
    /one interview/,
  );
  for (let i = 0; i < 22; i++)
    d.passages.push(
      passage("A", "z" + i, "Further answer.", i % 3 === 0 ? [beta] : []),
    );
  const v = { ...spec, chart: "sequence", filter: "Place", value: "West" },
    a = analyse(d, v);
  assert.equal(a.n, 25);
  const columns = [...new Set(a.records.map((r) => r.label))];
  assert.equal(columns.length, 9);
  assert.equal(columns.at(-1), "25");
  assert.equal(cell(a, beta, "1–3").n, 2);
  assert.equal(cell(a, beta, "1–3").den, 3);
  const included = includedInterview(d),
    originals = { ...included, passages: originalPassages(included.passages) };
  for (const c of a.records)
    assert.equal(mapEvidence(originals, v, c).passages.length, c.n);
  assert.deepEqual(
    mapEvidence(originals, v, cell(a, beta, "1–3")).passages.map((p) => p.id),
    ["a1", "a2"],
  );
  assert.ok(!JSON.stringify(a).includes("First answer."));
});
test("old interview pairs preserve a distinct working right-hand figure once; single-figure edits and surveys do not produce a copy", () => {
  const d = data(),
    p = {
      datasets: [d],
      active: d.id,
      views: [
        { chart: "bars" },
        { chart: "table", title: "My research figure" },
      ],
      figurePanels: "both",
      comparisonStarted: true,
      savedVisuals: [],
    };
  restoreInterviewFigures(p);
  assert.equal(p.comparisonStarted, false);
  assert.equal(d.interviews.figureScreen, "studio");
  assert.equal(p.figurePanels, "left");
  assert.deepEqual(p.savedVisuals[0].view, p.views[1]);
  restoreInterviewFigures(p);
  assert.equal(p.savedVisuals.length, 1);
  p.views[1].title = "An ignored inactive placeholder";
  restoreInterviewFigures(p);
  assert.equal(p.savedVisuals.length, 1);
  const survey = {
    ...p,
    comparisonStarted: true,
    datasets: [{ id: d.id, kind: "table" }],
    figurePanels: "both",
    savedVisuals: [],
  };
  restoreInterviewFigures(survey);
  assert.equal(survey.figurePanels, "both");
  assert.equal(survey.savedVisuals.length, 0);
});

import { selectedInterviewMapRequest } from "../src/interview-maps.js";
test("the bot can draw an explicitly requested map without guessing an interview or switching a named scope", () => {
  const d = data();
  assert.equal(
    selectedInterviewMapRequest("Draw the label overlap map", d, spec).chart,
    "overlap",
  );
  assert.equal(
    selectedInterviewMapRequest("Show labels through this interview", d, spec)
      .action,
    "answer",
  );
  assert.equal(
    selectedInterviewMapRequest("Show labels through this interview", d, {
      ...spec,
      filter: "source",
      value: "B",
    }).chart,
    "sequence",
  );
  assert.equal(
    selectedInterviewMapRequest(
      "Show labels through this interview excluding the final passages",
      d,
      spec,
    ),
    null,
  );
  assert.equal(
    selectedInterviewMapRequest(
      "Draw the label overlap map for unrelated codes",
      d,
      spec,
    ),
    null,
  );
});
test("two labels in separate answers can overlap at interview level without sharing a passage", () => {
  const d = data();
  d.passages = d.passages.filter((p) => p.id !== "q1");
  const v = { ...spec, patternMode: "interviews" },
    a = analyse(d, v);
  const pair = cell(a, alpha, beta);
  assert.equal(a.mapUnit, "interviews");
  assert.equal(a.n, 2);
  assert.equal(pair.n, 1);
  assert.equal(pair.den, 2);
  assert.equal(cell(analyse(d, spec), alpha, beta).n, 0);
  const included = includedInterview(d);
  const originals = {
    ...included,
    passages: originalPassages(included.passages),
  };
  assert.deepEqual(
    mapEvidence(originals, v, pair).passages.map((p) => p.id),
    ["a1", "a2"],
  );
});
