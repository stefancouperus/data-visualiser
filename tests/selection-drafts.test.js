import { test } from "node:test";
import assert from "node:assert/strict";
import {
  storeSelectionDrafts,
  restoreSelectionDrafts,
  reconcileSelectionDrafts,
} from "../src/selection-drafts.js";
import { corpus, makeTable } from "../src/import.js";
import { newView } from "../src/analysis.js";

test("portable selection drafts contain only changed choices and rebase on the confirmed figure", () => {
  const survey = makeTable(
    [
      ["Transport", "Campus"],
      ["Walk", "North"],
      ["Tram", "South"],
    ],
    "Travel",
  );
  const base = newView(survey);
  const drafted = { ...base, x: "c1", title: "Draft title" };
  const pending = new Map([
    [0, { base, view: drafted }],
    [1, { base, view: base }],
  ]);
  storeSelectionDrafts(survey, pending);
  assert.deepEqual(survey.figureSelectionDrafts, [
    { panel: 0, changes: { x: "c1" } },
    { panel: 1, changes: {} },
  ]);
  const confirmed = { ...base, chart: "dots", title: "Kept title" };
  const views = [confirmed, base];
  restoreSelectionDrafts(survey, views, pending);
  assert.equal(views[0].x, "c0");
  assert.deepEqual(pending.get(0).view, { ...confirmed, x: "c1" });
  survey.surveyWorkspace = { fields: ["c0"] };
  restoreSelectionDrafts(survey, views, pending);
  assert.equal(pending.has(0), false);
  assert.equal(pending.has(1), true);
  restoreSelectionDrafts(undefined, views, pending);
  assert.equal(pending.size, 0);
});

test("a staged interview focus uses only known labels, grouping names and included sources", () => {
  const d = corpus(
    "Reading",
    [
      { id: "p1", source: "First", text: "Fiction.", codes: ["Genre"] },
      { id: "p2", source: "Second", text: "Travel.", codes: ["Genre"] },
    ],
    ["First", "Second"],
  );
  const base = newView(d),
    staged = new Map();
  d.metadata = {
    First: { Programme: "Arts" },
    Second: { Programme: "Engineering" },
  };
  const changes = {
    task: "patterns",
    items: ["Genre"],
    groupBy: "Programme",
    filter: "source",
    value: "Second",
  };
  const valid = (value) => {
    d.figureSelectionDrafts = [{ panel: 0, changes: value }];
    restoreSelectionDrafts(d, [base], staged);
    return staged.has(0);
  };
  assert.ok(valid(changes));
  for (const invalid of [
    { items: ["Unknown"] },
    { groupBy: "Unknown" },
    { value: "Missing interview" },
    { chart: "Missing chart" },
    { filter: "Programme", value: "Unknown" },
    { task: "model" },
    { items: "Genre" },
    { title: "Unreviewed title" },
  ])
    assert.equal(valid({ ...changes, ...invalid }), false);
});

test("changing a shortlist preserves a compatible pending selection and clears a removed question", () => {
  const d = makeTable(
    [
      ["A", "B", "C"],
      ["Yes", "No", "Other"],
      ["No", "Yes", "More"],
    ],
    "Example",
  );
  const old = newView(d),
    pending = new Map([[0, { base: old, view: { ...old, x: "c1" } }]]);
  d.surveyWorkspace = { fields: ["c0", "c1", "c2"] };
  const suggested = { ...old, task: "patterns", items: ["c0", "c1", "c2"] };
  assert.equal(reconcileSelectionDrafts(d, [suggested], pending), false);
  assert.equal(pending.get(0).view.task, "one");
  assert.equal(pending.get(0).view.x, "c1");
  assert.equal(pending.get(0).view.items, undefined);
  assert.equal(suggested.task, "patterns");
  d.surveyWorkspace.fields = ["c0", "c2"];
  assert.equal(reconcileSelectionDrafts(d, [old], pending), true);
  assert.equal(pending.size, 0);
});
