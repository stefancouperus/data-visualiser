import test from "node:test";
import assert from "node:assert/strict";
import {
  fresh,
  verifyProject,
  settingsProject,
  reattach,
} from "../src/project.js";
import { filteredRows } from "../src/import.js";
import { analyse } from "../src/analysis.js";
import {
  confirmSurveyFields,
  confirmSurveyGoal,
  startSurveyWorkspace,
  scopedSurvey,
  viewQuestions,
} from "../src/survey-workspace.js";
import { reviewSurveySuggestions } from "../src/survey-workspace-ui.js";
import { workingDatasets } from "../src/project-method.js";
import {
  writtenAnswerSet,
  refreshWrittenAnswers,
} from "../src/open-answers.js";

function survey() {
  const fields = [
    ["a", "Satisfaction", "ordered", ["Yes", "No"], ["outcome"]],
    ["b", "Intention", "category", ["Yes", "No"], ["outcome"]],
    ["g", "Cohort", "category", ["A", "B"], ["grouping"]],
    ["m", "Eligibility", "multiple", ["Exclude", "Include"], []],
    ["w", "Explain your answer", "text", ["First", "Second"], ["open"]],
  ].map(([id, label, type, levels, roles]) => ({
    id,
    label,
    type,
    levels,
    roles,
    raw: label,
    separator: ",",
  }));
  const d = {
    kind: "table",
    name: "Test",
    id: "survey",
    fields,
    rows: [
      { a: "Yes", b: "Yes", g: "A", m: "Exclude,Include", w: "First" },
      { a: "No", b: "Yes", g: "B", m: "Include", w: "Second" },
    ],
    rules: [{ field: "m", mode: "option", value: "Exclude" }],
  };
  return { ...fresh(), datasets: [d], active: "survey", confirmed: ["survey"] };
}
test("confirmed questions scope both panels and retain exclusions on hidden columns", () => {
  const p = survey(),
    d = p.datasets[0];
  startSurveyWorkspace(d);
  confirmSurveyGoal(p, d.id);
  const scoped = confirmSurveyFields(p, d, ["bad", "a", "b", "g", "a"]);
  assert.deepEqual(
    scoped.fields.map((f) => f.id),
    ["a", "b", "g"],
  );
  assert.equal(scopedSurvey(d), scoped);
  assert.deepEqual(p.views[0].items, ["a", "b"]);
  assert.equal(p.views[0].groupBy, "g");
  assert.equal(p.views[0].chart, "grid");
  assert.deepEqual(p.views[0], p.views[1]);
  assert.deepEqual(filteredRows(scoped), [d.rows[1]]);
  assert.equal(d.fields.length, 5);
  assert.throws(() => confirmSurveyFields(p, d, []), /at least one/);
  const restored = verifyProject(structuredClone(p));
  assert.deepEqual(scopedSurvey(restored.datasets[0]).fields, scoped.fields);
  const settings = settingsProject(p);
  assert.deepEqual(
    reattach(settings, [d]).datasets[0].surveyWorkspace,
    d.surveyWorkspace,
  );
  const next = confirmSurveyFields(p, d, ["b"]);
  assert.deepEqual(
    next.fields.map((f) => f.id),
    ["b"],
  );
  assert.deepEqual(viewQuestions(p.views[1]), ["b"]);
});
test("old survey projects migrate their two current views, including group, filter and predictors", () => {
  const p = survey();
  p.views = [
    { x: "a", filter: "m" },
    { outcome: "b", predictors: ["g"], x: "invalid" },
  ];
  const restored = verifyProject(p);
  assert.deepEqual(restored.datasets[0].surveyWorkspace.fields, [
    "a",
    "m",
    "b",
    "g",
  ]);
  assert.equal(restored.datasets[0].surveyWorkspace.stage, "visual");
  assert.deepEqual(restored.views, p.views);
});

test("reconfirming edited roles on the same questions updates both figures and preserves saved work", () => {
  const p = survey(),
    d = p.datasets[0];
  confirmSurveyFields(p, d, ["a", "b"]);
  p.views[0].title = "My original figure";
  p.savedVisuals = [{ view: structuredClone(p.views[0]) }];
  confirmSurveyFields(p, d, ["b", "a"]);
  assert.equal(p.views[0].title, "My original figure");
  d.fields[1].roles = ["explanatory"];
  d.surveyWorkspace.stage = "questions";
  const restored = verifyProject(structuredClone({ ...p, savedVisuals: [] }));
  for (const owner of [p, restored]) {
    const source = owner.datasets[0];
    confirmSurveyFields(owner, source, ["a", "b"]);
    for (const view of owner.views) {
      assert.deepEqual(view.items, ["a"]);
      assert.equal(view.groupBy, "b");
    }
  }
  assert.equal(p.savedVisuals[0].view.title, "My original figure");
  d.unit = "district";
  assert.equal(scopedSurvey(d).unit, "district");
  d.fields[1].roles = ["open"];
  d.fields[1].type = "text";
  confirmSurveyFields(p, d, ["a", "b"]);
  assert.deepEqual(viewQuestions(p.views[0]), ["a"]);
});

test("the first figure uses a numerical grouping variable or numerical explanation with its chosen outcome", () => {
  const p = survey(),
    d = p.datasets[0];
  for (const f of d.fields.slice(0, 2)) {
    f.type = "number";
    f.levels = Array.from({ length: 42 }, (_, i) => String(i + 1));
  }
  d.rows = d.fields[0].levels.map((b, i) => ({ a: String(i + 4), b }));
  d.fields[1].roles = ["grouping"];
  let scoped = confirmSurveyFields(p, d, ["a", "b"]);
  assert.equal(p.views[0].chart, "box");
  let result = analyse(scoped, p.views[0]);
  assert.ok(result.records.length > 1 && result.records.length < 10);
  assert.equal(
    result.records.reduce((sum, row) => sum + row.n, 0),
    42,
  );
  assert.equal(result.records[0].minimum, 4);
  d.fields[1].roles = ["explanatory"];
  scoped = confirmSurveyFields(p, d, ["a", "b"]);
  assert.equal(p.views[0].chart, "scatter");
  assert.equal(p.views[0].x, "b");
  assert.equal(p.views[0].y, "a");
  result = analyse(scoped, p.views[0]);
  assert.equal(result.points.length, 42);
});
test("written answer groups follow the shortlist and coding persists when its question is deselected", () => {
  const p = survey(),
    d = p.datasets[0];
  confirmSurveyFields(p, d, ["w", "g"]);
  const answers = writtenAnswerSet(p, d, "w", "", true);
  assert.deepEqual(answers.metadata[answers.sources[0]], { Cohort: "B" });
  answers.passages[0].codes = ["Kept"];
  confirmSurveyFields(p, d, ["a"]);
  refreshWrittenAnswers(p, d);
  assert.deepEqual(
    workingDatasets(p).map((d) => d.id),
    ["survey"],
  );
  confirmSurveyFields(p, d, ["w", "a"]);
  refreshWrittenAnswers(p, d);
  assert.ok(workingDatasets(p).includes(answers));
  assert.deepEqual(answers.metadata[answers.sources[0]], {
    Satisfaction: "No",
  });
  assert.deepEqual(answers.passages[0].codes, ["Kept"]);
});
test("bot suggestions only use present questions and recognised project roles", () => {
  const d = survey().datasets[0];
  const suggestions = reviewSurveySuggestions(d, [
    { id: "outside", roles: ["outcome"] },
    { id: "a", roles: ["outcome", "invented"], reason: "Relevant" },
    { id: "a", roles: ["open"] },
    { id: "b", roles: ["invented"] },
  ]);
  assert.deepEqual(suggestions, [
    { field: d.fields[0], roles: ["outcome"], reason: "Relevant" },
  ]);
});

test("historic written-answer groups are hidden reversibly when the parent shortlist changes", () => {
  const p = survey(),
    d = p.datasets[0];
  const original = writtenAnswerSet(p, d, "w", "", false);
  original.passages[0].codes = ["Existing work"];
  const source = original.sources[0];
  confirmSurveyFields(p, d, ["w", "g"]);
  refreshWrittenAnswers(p, d);
  assert.deepEqual(original.metadata[source], { Cohort: "B" });
  confirmSurveyFields(p, d, ["w", "a"]);
  refreshWrittenAnswers(p, d);
  assert.deepEqual(original.metadata[source], { Satisfaction: "No" });
  assert.deepEqual(original.passages[0].codes, ["Existing work"]);
  assert.ok(workingDatasets(p).includes(original));
  confirmSurveyFields(p, d, ["g"]);
  assert.ok(!workingDatasets(p).includes(original));
});
