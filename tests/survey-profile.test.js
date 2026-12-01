import test from "node:test";
import assert from "node:assert/strict";
import { analyse } from "../src/analysis.js";
import { sharedSurveyScale } from "../src/survey-profile.js";
import {
  figureParts,
  figurePresentation,
  figureScope,
} from "../src/figure-edits.js";
import { profileLayout, profileCells } from "../src/survey-profile-chart.js";

const field = (id, label, levels, type = "ordered") => ({
  id,
  label,
  levels,
  type,
});
const scale = ["Low", "Medium", "High"];
function project() {
  return {
    kind: "table",
    unit: "response",
    rules: [{ field: "keep", value: "no" }],
    fields: [
      field("x", "First item", scale),
      field("y", "Second item", scale),
      field("g", "Group", ["North", "South", "East"], "category"),
      field("keep", "Include?", ["yes", "no"], "category"),
    ],
    rows: [
      { g: "North", x: "High", y: "High" },
      { g: "North", x: "High", y: "Low" },
      { g: "North", x: "", y: "Medium" },
      { g: "South", x: "Low", y: "Low" },
      { g: "South", x: "Medium", y: "" },
      { g: "East", x: "", y: "Low" },
      { g: "", x: "High", y: "High" },
      { g: "North", x: "Low", y: "High", keep: "no" },
    ],
  };
}
const view = {
  task: "patterns",
  patternMode: "separate",
  items: ["x", "y"],
  chart: "profile",
  groupBy: "g",
  percentBase: "group",
};
const match = (a, f, g, l) =>
  a.records.find((r) => r.fieldId === f && r.groupValue === g && r.label === l);
test("overlaid profiles reuse separate answered denominators, retain real zeroes and expose unanswered items", () => {
  const a = analyse(project(), view);
  assert.equal(a.surveyProfile.ordered, true);
  assert.equal(match(a, "x", "North", "High").n, 2);
  assert.equal(match(a, "x", "North", "High").den, 2);
  assert.equal(match(a, "x", "North", "High").value, 100);
  assert.equal(match(a, "y", "North", "High").n, 1);
  assert.equal(match(a, "y", "North", "High").den, 3);
  assert.equal(match(a, "x", "North", "Low").n, 0);
  assert.equal(match(a, "x", "North", "Low").undefinedShare, false);
  assert.equal(match(a, "x", "East", "Low").den, 0);
  assert.equal(match(a, "x", "East", "Low").undefinedShare, true);
  assert.match(a.note, /1 record omitted for missing Group/);
  const plain = analyse(project(), { ...view, groupBy: "" });
  assert.equal(match(plain, "x", "", "High").n, 3);
  assert.equal(match(plain, "x", "", "High").den, 5);
  assert.equal(match(plain, "y", "", "High").den, 6);
  assert.deepEqual(plain.surveyProfile.levels, scale);
  const filtered = analyse(project(), { ...view, filter: "g", value: "South" });
  assert.deepEqual(
    filtered.groupSizes.map((g) => g.group),
    ["South"],
  );
});
test("switching between overlaying questions or groups retains data and its evidence indices after editing legend order", () => {
  const v = { ...view, profileSeries: "groups" };
  const a = analyse(project(), v);
  assert.equal(a.surveyProfile.groupSeries, true);
  const edited = {
    ...v,
    figureEdits: {
      scope: figureScope(v),
      dimensions: {
        subgroups: { order: ["South", "North", "East"] },
        questions: { order: ["Second item", "First item"] },
      },
    },
  };
  const layout = profileLayout(a, figurePresentation(a, edited).order);
  assert.deepEqual(layout.panels, ["Second item", "First item"]);
  assert.deepEqual(layout.series, ["South", "North", "East"]);
  const { r, i } = profileCells(a.records, true)
    .get("First item")
    .get("North")
    .get("High");
  assert.equal(r, a.records[i]);
  assert.equal(r.n, 2);
  assert.equal(r.fieldId, "x");
  assert.equal(
    figureParts(a, v).find((d) => d.key === "labels").reorder,
    false,
  );
});
test("unordered labels use unconnected marks, even with shuffled category records; different ordered scales and multiple-answer items are unavailable", () => {
  const d = project();
  d.fields[0] = field("x", "First item", ["A", "B", "C"], "category");
  d.fields[1] = field("y", "Second item", ["C", "A", "B"], "category");
  assert.deepEqual(sharedSurveyScale(d, view), {
    levels: ["A", "B", "C"],
    ordered: false,
  });
  d.fields[1].type = "ordered";
  d.fields[0].type = "ordered";
  assert.equal(sharedSurveyScale(d, view), null);
  d.fields[1].levels = ["B", "C", "D"];
  assert.equal(sharedSurveyScale(d, view), null);
  d.fields[1] = {
    ...d.fields[0],
    id: "y",
    label: "Second item",
    type: "multiple",
  };
  assert.equal(sharedSurveyScale(d, view), null);
  assert.equal(
    sharedSurveyScale(project(), { ...view, percentBase: "answer" }),
    null,
  );
});
test("recognisable partially observed agreement scales use genuine gaps, while questionnaire-confirmed unused choices draw zero", () => {
  const d = project();
  const first = d.fields[0],
    second = d.fields[1];
  const agree = [
    "Strongly disagree",
    "Disagree",
    "Neither agree nor disagree",
    "Agree",
    "Strongly agree",
  ];
  first.type = second.type = "category";
  first.levels = ["Agree", "Strongly agree"];
  second.levels = [...agree].reverse();
  d.rows = [
    { g: "North", x: "Agree", y: "Strongly disagree" },
    { g: "North", x: "Strongly agree", y: "Strongly agree" },
  ];
  const a = analyse(d, view);
  assert.equal(a.surveyProfile.ordered, true);
  assert.deepEqual(a.surveyProfile.levels, agree);
  assert.equal(match(a, "x", "North", "Disagree"), undefined);
  assert.match(a.note, /gap/);
  first.answerLabels = agree.map((label, i) => [String(i), label]);
  const known = analyse(d, view);
  assert.equal(match(known, "x", "North", "Disagree").n, 0);
  assert.equal(match(known, "x", "North", "Disagree").den, 2);
  second.answerLabels = second.levels
    .slice(1)
    .map((label, i) => [String(i), label]);
  second.levels = second.levels.slice(1);
  assert.equal(sharedSurveyScale(d, view), null);
});
test("substantive opt-out answers remain in the denominator and numeric levels retain numerical order", () => {
  const d = project();
  d.fields[0].type = d.fields[1].type = "category";
  d.fields[0].levels = d.fields[1].levels = ["Yes", "No", "Don't know"];
  d.rows = [
    { g: "North", x: "Yes", y: "No" },
    { g: "North", x: "Don't know", y: "Yes" },
  ];
  const a = analyse(d, view);
  assert.equal(a.surveyProfile.ordered, false);
  assert.equal(match(a, "x", "North", "Don't know").den, 2);
  assert.equal(match(a, "x", "North", "Don't know").n, 1);
  d.fields[0].type = d.fields[1].type = "number";
  d.fields[0].levels = ["8", "1", "12"];
  d.fields[1].levels = ["12", "8", "1"];
  assert.deepEqual(sharedSurveyScale(d, view), {
    levels: ["1", "8", "12"],
    ordered: false,
  });
  d.fields[0].levels = d.fields[1].levels = ["1", "3", "5"];
  assert.equal(sharedSurveyScale(d, view).ordered, true);
  d.fields[0].type = d.fields[1].type = "ordered";
  d.fields[0].levels = d.fields[1].levels = ["Low", "High", "Don't know"];
  assert.equal(sharedSurveyScale(d, view).ordered, false);
});
