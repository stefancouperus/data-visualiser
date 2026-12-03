import assert from "node:assert/strict";
import test from "node:test";
import { makeTable } from "../src/import.js";
import { analyse } from "../src/analysis.js";
import { sharedSurveyScale } from "../src/survey-profile.js";
import { extraSurveyPatternCharts, patternChoices } from "../src/patterns.js";
import { chartChoices } from "../src/screens.js";
import { combinedAnswerTotals } from "../src/combined-answers.js";
import {
  answerGroupingFields,
  displayAnswerOptions,
  formatAnswerGrouping,
  originalAnswerOptions,
  validatedAnswerGroups,
} from "../src/answer-option-groups.js";

const agreement = { label: "Agree", options: ["Strongly agree", "Agree"] };
const disagreement = {
  label: "Disagree",
  options: ["Strongly disagree", "Disagree"],
};
const groups = [disagreement, agreement];

test("histogram ranges retain totals for evidence and chat while area reflects frequency", () => {
  const d = makeTable([
    ["Score", "Campus"], ["5", "A"], ["4", "A"], ["4", "B"],
    ["3", "B"], ["1", "B"], ["", "A"],
  ], "Ratings");
  d.fields[0].levels.push("2");
  const v = {
    task: "one", chart: "hist", measure: "count", x: "c0",
    answerGroups: { c0: [{ label: "High", options: ["4", "5"] }] },
  };
  const a = analyse(d, v);
  assert.deepEqual(a.records.map(r => [r.label, r.n, r.height]), [
    ["1", 1, 1], ["2", 0, 0], ["3", 1, 1], ["High", 3, 1.5],
  ]);
  assert.deepEqual(originalAnswerOptions(d, v, "c0", "High"), ["4", "5"]);
  const count = combinedAnswerTotals(d, v, [{field:"c0", answers:["High"]}]).results[0];
  assert.deepEqual([count.n, count.den], [3, 5]);
  const percent = analyse(d, {...v, measure:"percent"}).records.at(-1);
  assert.deepEqual([percent.lo, percent.hi, percent.value, percent.height], [3.5, 5.5, 60, 30]);
  const filtered = analyse(d, {...v, filter:"c1", value:"A"});
  assert.deepEqual(filtered.records.map(r => [r.lo, r.hi]), a.records.map(r => [r.lo, r.hi]));
  assert.deepEqual(filtered.records.map(r => r.n), [0, 0, 0, 2]);
});

test("decimal ranges share boundaries and equally wide ranges show totals as heights", () => {
  const d = makeTable([["Value"], ["0.5"], ["1"], ["1.5"], ["2"], ["2"]], "Values");
  const v = {task:"one", chart:"hist", x:"c0", answerGroups:{c0:[
    {label:"Low",options:["0.5","1"]}, {label:"High",options:["1.5","2"]},
  ]}};
  const a = analyse(d, v);
  assert.equal(a.histogramAxisUnit, a.unit);
  assert.deepEqual(a.records.map(r => [r.lo, r.hi, r.height]), [[0.25,1.25,2],[1.25,2.25,3]]);
});
const view = {
  task: "one",
  chart: "bars",
  measure: "percent",
  x: "c0",
  answerGroups: { c0: groups, c1: groups },
};
const both = {
  ...view,
  task: "patterns",
  items: ["c0", "c1"],
  patternMode: "separate",
  chart: "grid",
  groupBy: "c2",
};
function survey() {
  const choices = [
    "Strongly disagree",
    "Disagree",
    "Neutral",
    "Agree",
    "Strongly agree",
    "Don't know",
  ];
  const d = makeTable(
    [
      ["Service A", "Service B", "Group", "Record"],
      ["Strongly agree", "", "North", "Use"],
      ["Agree", "Disagree", "North", "Use"],
      ["Disagree", "Strongly agree", "South", "Use"],
      ["Don't know", "Agree", "South", "Use"],
      ["", "Agree", "", "Use"],
      ["Strongly disagree", "Don't know", "North", "Exclude"],
    ],
    "Example",
  );
  for (const f of d.fields.slice(0, 2)) {
    f.levels = choices.slice();
    f.type = "ordered";
  }
  d.rules = [{ field: "c3", value: "Exclude" }];
  return d;
}

test("combine original choices for categorical figures, retain known zeros and filter original answers", () => {
  const d = survey();
  const snapshot = structuredClone(d);
  for (const chart of [
    "bars",
    "dots",
    "table",
    "small",
    "stack",
    "grid",
    "gap",
  ]) {
    const grouped = ["gap", "stack", "small", "grid"].includes(chart);
    const v = { ...view, chart, ...(grouped && { task: "group", y: "c2" }) };
    const a = analyse(d, v);
    const rows = a.records.filter((r) => !grouped || r.group === "North");
    assert.deepEqual(
      rows.map((r) => r.label),
      ["Disagree", "Neutral", "Agree", "Don't know"],
    );
    assert.deepEqual(
      rows.map((r) => r.n),
      grouped ? [0, 0, 2, 0] : [1, 0, 2, 1],
    );
    assert.equal(rows[2].value, grouped ? 100 : 50);
    assert.deepEqual(rows[2].originalOptions, ["Agree", "Strongly agree"]);
    assert.deepEqual(
      originalAnswerOptions(d, v, "c0", "Agree"),
      rows[2].originalOptions,
    );
    assert.match(
      a.answerGroupingNote,
      /“Agree” includes “Agree” and “Strongly agree”/,
    );
  }
  const filtered = analyse(d, {
    ...view,
    filter: "c0",
    value: "Strongly agree",
  });
  assert.equal(filtered.records.find((r) => r.label === "Agree").den, 1);
  assert.deepEqual(d, snapshot);
});

test("the chart chooser offers categorical charts for confirmed numerical scales and simplified long scales", () => {
  const d = makeTable(
    [
      ["Rating", "Group", "Location", "Previous location"],
      ...Array.from({ length: 14 }, (_, i) => [
        String((i % 5) + 1),
        i % 2 ? "A" : "B",
        "Location " + i,
        "Location " + i,
      ]),
    ],
    "Ratings",
  );
  const v = { x: "c0", task: "one", chart: "hist" };
  assert.ok(!chartChoices(d, v).includes("bars"));
  const field = d.fields[0];
  field.answerLabels = field.levels.map((s) => [s, s]);
  for (const chart of ["bars", "dots", "stack", "hist"])
    assert.ok(chartChoices(d, v).includes(chart));
  const grouped = { ...v, task: "group", y: "c1", chart: "table" };
  for (const chart of ["bars", "dots", "stack", "grid"])
    assert.ok(chartChoices(d, grouped).includes(chart));
  const locations = { ...v, x: "c2", chart: "bars" };
  assert.ok(!chartChoices(d, locations).includes("stack"));
  locations.answerGroups = {
    c2: [{ label: "Area one", options: d.fields[2].levels.slice(0, 10) }],
  };
  assert.ok(chartChoices(d, locations).includes("stack"));
  const movement = {
    task: "patterns",
    items: ["c2", "c3"],
    patternMode: "separate",
    chart: "bars",
    answerGroups: { ...locations.answerGroups, c3: locations.answerGroups.c2 },
  };
  for (const chart of ["grid", "stack", "profile"])
    assert.ok(chartChoices(d, movement).includes(chart));
  assert.equal(
    analyse(d, { ...movement, chart: "profile" }).surveyProfile.levels.length,
    5,
  );
  const { answerGroupings } = analyse(d, locations);
  const formatted = formatAnswerGrouping(
    answerGroupings,
    ["Location", "Another question"],
    () => "West",
    () => "Region",
  );
  assert.match(formatted, /“West” includes “Location 0”/);
  assert.match(formatted, /For “Region”/);
});

test("each outcome, group, denominator direction and compatible overlay uses the same original responses", () => {
  const d = survey();
  const row = (a, id, group, label) =>
    a.records.find(
      (r) => r.fieldId === id && r.groupValue === group && r.label === label,
    );
  const shares = analyse(d, both);
  const groupMix = analyse(d, { ...both, percentBase: "answer" });
  const overlay = analyse(d, { ...both, chart: "profile" });
  assert.deepEqual(overlay.surveyProfile.levels, [
    "Disagree",
    "Neutral",
    "Agree",
    "Don't know",
  ]);
  for (const a of [shares, overlay]) {
    assert.deepEqual(
      [row(a, "c0", "North", "Agree").n, row(a, "c0", "North", "Agree").den],
      [2, 2],
    );
    assert.deepEqual(
      [row(a, "c1", "North", "Agree").n, row(a, "c1", "North", "Agree").den],
      [0, 1],
    );
    assert.deepEqual(
      [row(a, "c1", "South", "Agree").n, row(a, "c1", "South", "Agree").den],
      [2, 2],
    );
  }
  assert.deepEqual(
    [
      row(groupMix, "c1", "North", "Agree").n,
      row(groupMix, "c1", "North", "Agree").den,
    ],
    [0, 2],
  );
  const inconsistent = {
    ...both,
    answerGroups: { c0: [agreement], c1: [disagreement] },
    chart: "profile",
  };
  assert.equal(sharedSurveyScale(d, inconsistent), null);
  assert.deepEqual(
    extraSurveyPatternCharts(d, { ...inconsistent, groupBy: "" }),
    [],
  );
  assert.deepEqual(extraSurveyPatternCharts(d, { ...both, groupBy: "" }), [
    "grid",
    "stack",
  ]);
  assert.throws(() => analyse(d, inconsistent), /same combined categories/);
  const reordered = {
    ...both,
    answerGroups: { c0: [agreement], c1: [agreement] },
  };
  assert.equal(
    sharedSurveyScale(d, reordered).levels.includes("Strongly agree"),
    false,
  );
});

test("joint patterns combine before ranking, preserve empty pairs and use complete answers in each subgroup", () => {
  const d = survey();
  d.rows.push({ c0: "Strongly disagree", c1: "Agree", c2: "South", c3: "Use" });
  const v = { ...both, groupBy: "", patternMode: "together" };
  const grid = analyse(d, v);
  assert.deepEqual(grid.matrixAxes, ["Service A", "Service B"]);
  assert.equal(grid.records.length, 16);
  assert.match(grid.answerGroupingNote, /“Agree” includes “Agree” and “Strongly agree”/);
  const paired = grid.records.find((r) => r.group === "Disagree" && r.label === "Agree");
  assert.equal(paired.n, 2);
  assert.equal(paired.den, 4);
  assert.deepEqual(paired.keyParts, [["Disagree"], ["Agree"]]);
  assert.equal(grid.records.find((r) => r.group === "Neutral" && r.label === "Agree").n, 0);
  for (const chart of ["bars", "dots", "table"]) {
    const ranked = analyse(d, { ...v, chart });
    assert.equal(ranked.distinctPatterns, 3);
    assert.deepEqual(ranked.records[0].keyParts, paired.keyParts);
    assert.equal(ranked.records[0].n, 2);
    const split = analyse(d, { ...v, chart, groupBy: "c2" });
    const cell = split.records.find((r) => r.groupValue === "South" && r.label === "Disagree · Agree");
    assert.equal(cell.n, 2);
    assert.equal(cell.den, 3);
  }
});

test("a long numerical scale becomes available for joint questions once combined", () => {
  const d = makeTable([
    ["Score", "Choice"],
    ...Array.from({ length: 21 }, (_, i) => [String(i), i % 2 ? "A" : "B"]),
  ], "Scores");
  const v = {
    task: "one", x: "c1", chart: "bars",
    answerGroups: { c0: [{ label: "Lower", options: d.fields[0].levels.slice(0, 15) }] },
  };
  assert.deepEqual(patternChoices(d).map(([id]) => id), ["c1"]);
  assert.deepEqual(patternChoices(d, v).map(([id]) => id), ["c0", "c1"]);
  const joint = { ...v, task: "patterns", items: ["c0", "c1"], patternMode: "together" };
  assert.ok(chartChoices(d, joint).includes("grid"));
  const grid = analyse(d, { ...joint, chart: "grid" });
  assert.equal(grid.records.length, 14);
  assert.equal(grid.records.find((r) => r.group === "Lower" && r.label === "B").n, 8);
});

test("renaming one response preserves its original evidence, count and position alongside merged answers", () => {
  const d = survey();
  const snapshot = structuredClone(d);
  const rename = { label: "Unsure", options: ["Don't know"] };
  for (const chart of ["bars", "dots", "table", "stack"]) {
    const v = { ...view, chart, answerGroups: { c0: [...groups, rename] } };
    assert.deepEqual(analyse(d, v).records.map(r => [r.label, r.n]), [
      ["Disagree", 1], ["Neutral", 0], ["Agree", 2], ["Unsure", 1],
    ]);
    assert.deepEqual(originalAnswerOptions(d, v, "c0", "Unsure"), ["Don't know"]);
    const total = combinedAnswerTotals(d, v, [{ field: "c0", answers: ["Unsure"] }]).results[0];
    assert.deepEqual([total.n, total.den], [1, 4]);
  }
  assert.deepEqual(d, snapshot);
});

test("a binary question allows either response to be renamed while retaining two categories", () => {
  const d = survey();
  const field = d.fields[2];
  const v = {
    ...view, x: field.id,
    answerGroups: { [field.id]: [{ label: "Northern", options: ["North"] }] },
  };
  assert.deepEqual(answerGroupingFields(d, v), [field]);
  assert.deepEqual(displayAnswerOptions(d, v, field), ["Northern", "South"]);
  assert.throws(() => validatedAnswerGroups(field, [{ label: "All", options: ["North", "South"] }]));
});

test("offer only closed single-answer outcomes on categorical charts, and validate original labels without collisions", () => {
  const d = survey();
  const field = d.fields[0];
  for (const invalid of [
    [{ label: "Other", options: [] }],
    [{ label: "Agree", options: ["Don't know"] }],
    [agreement, { label: "Other", options: ["Strongly agree"] }],
    [agreement, { label: "Agree", options: ["Don't know"] }],
    [{ label: "", options: ["Agree", "Strongly agree"] }],
    [agreement, { label: "Other", options: ["Strongly agree", "Neutral"] }],
    [{ label: "Neutral", options: ["Agree", "Strongly agree"] }],
    [{ label: "All", options: field.levels }],
    [{ label: "Other", options: ["Agree", "unknown"] }],
  ])
    assert.throws(() => validatedAnswerGroups(field, invalid));
  assert.deepEqual(
    validatedAnswerGroups(field, [agreement, disagreement]).map((g) => g.label),
    ["Disagree", "Agree"],
  );
  assert.deepEqual(displayAnswerOptions(d, view, field), [
    "Disagree",
    "Neutral",
    "Agree",
    "Don't know",
  ]);
  for (const chart of [
    "hist",
    "model",
    "cumulative",
    "scatter",
    "density",
    "line",
    "box",
    "excerpts",
  ]) {
    assert.deepEqual(answerGroupingFields(d, { ...view, chart }), []);
  }
  field.type = "number";
  assert.deepEqual(answerGroupingFields(d, view), []);
  field.answerLabels = field.levels.map((s, i) => [String(i), s]);
  assert.deepEqual(answerGroupingFields(d, view), [field]);
  for (const type of ["multiple", "text", "date", "metadata"]) {
    field.type = type;
    assert.deepEqual(answerGroupingFields(d, view), []);
  }
});
