import test from "node:test";
import assert from "node:assert/strict";
import { makeTable } from "../src/import.js";
import { patternSummary } from "../src/patterns.js";
import { applyAnswerLabels } from "../src/survey-labels.js";
import { answerGroupShortcut } from "../src/survey-ordinal.js";

test("the agreement shortcut retains original wording and leaves neutral and non-substantive replies separate", () => {
  const shortcut = answerGroupShortcut([
    "Helemaal mee eens",
    "Mee eens",
    "Neutraal",
    "Mee oneens",
    "Helemaal mee oneens",
    "Weet niet",
  ]);
  assert.deepEqual(shortcut.groups, [
    { label: "Mee oneens", options: ["Mee oneens", "Helemaal mee oneens"] },
    { label: "Mee eens", options: ["Helemaal mee eens", "Mee eens"] },
  ]);
  for (const other of [
    ["Left", "Centre", "Right", "Neutral", "Other"],
    ["Strongly agree", "Agree", "Neutral", "Disagree", "Unknown meaning"],
    ["1", "2", "3", "4", "5"],
  ])
    assert.equal(answerGroupShortcut(other), null);
});

test("scale shortcuts use the actual frequency, satisfaction, likelihood or intensity labels", () => {
  for (const [family, options] of [
    ["frequency", ["Never", "Rarely", "Sometimes", "Often", "Always"]],
    ["frequency", ["Nooit", "Zelden", "Soms", "Vaak", "Altijd"]],
    ["satisfaction", ["Very dissatisfied", "Dissatisfied", "Neutral", "Satisfied", "Very satisfied"]],
    ["satisfaction", ["Zeer ontevreden", "Ontevreden", "Neutraal", "Tevreden", "Zeer tevreden"]],
    ["likelihood", ["Very unlikely", "Unlikely", "Neutral", "Likely", "Very likely"]],
    ["likelihood", ["Zeer onwaarschijnlijk", "Onwaarschijnlijk", "Neutraal", "Waarschijnlijk", "Zeer waarschijnlijk"]],
    ["intensity", ["Very low", "Low", "Moderate", "High", "Very high"]],
  ]) {
    const shortcut = answerGroupShortcut([...options, "Don't know"]);
    assert.equal(shortcut.family, family);
    assert.deepEqual(shortcut.groups.map((group) => group.options), [
      options.slice(0, 2), options.slice(3),
    ]);
    assert.ok(shortcut.groups.every((group) => group.label === group.options.join(" / ")));
  }
  assert.equal(answerGroupShortcut(["Never", "Rarely", "Sometimes", "Often"]), null);
});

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

test("one question, cross-tabs, overlays and published group charts use questionnaire order and retain unanswered options", async () => {
  const { analyse } = await import("../src/analysis.js");
  const { optionLevels } = await import("../src/survey-answers.js");
  const { labelledSurvey } = await import("../src/survey-labels.js");
  const { restoreSurveyScales } = await import("../src/survey-ordinal.js");
  const d = makeTable(
    [
      ["Q1", "Q2", "Q3"],
      ["2", "2", "2"],
      ["1", "", "1"],
      ["2", "1", "2"],
    ],
    "Town services",
  );
  const scale = [
    "Fully agree",
    "Agree",
    "Neutral",
    "Disagree",
    "Strongly disagree",
  ];
  const groups = ["North", "South", "West"];
  const q = (id, name, choices) => ({
    Element: "SQ",
    Payload: {
      QuestionID: id,
      QuestionText: name,
      QuestionType: "MC",
      Selector: "SAVR",
      ChoiceOrder: choices.map((_, i) => i + 1),
      Choices: Object.fromEntries(
        choices.map((name, i) => [i + 1, { Display: name }]),
      ),
    },
  });
  const result = labelledSurvey(d, {
    SurveyElements: [
      q("Q1", "First item", scale),
      q("Q2", "Second item", scale),
      q("Q3", "Area", groups),
    ],
  });
  assert.equal(result.decoded, 3);
  const survey = result.copy;
  const [first, second] = survey.fields;
  const profile = {
    task: "patterns",
    patternMode: "separate",
    chart: "profile",
    items: ["c0", "c1"],
    groupBy: "c2",
  };
  const views = [
    { task: "one", chart: "bars", x: "c0", measure: "percent" },
    { task: "group", chart: "grid", x: "c0", y: "c2", measure: "percent" },
    { ...profile, chart: "stack" },
    { ...profile, chart: "table" },
    profile,
  ];
  for (const view of views) {
    const a = analyse(survey, view);
    assert.deepEqual([...new Set(a.records.map((r) => r.label))], scale);
    if (a.surveyProfile)
      assert.deepEqual(a.surveyProfile, {
        levels: scale,
        ordered: true,
        groupSeries: false,
      });
    assert.ok(
      a.records
        .filter((r) => r.label === "Neutral" && r.den > 0)
        .every((r) => r.n === 0 && r.value === 0 && !r.undefinedShare),
    );
    const split = view.groupBy || view.y;
    if (split) {
      assert.deepEqual(
        [...new Set(a.records.map((r) => r.groupValue ?? r.group))],
        groups,
      );
      const west = a.records.filter(
        (r) => (r.groupValue ?? r.group) === "West",
      );
      assert.ok(
        west.length >= scale.length &&
          west.every((r) => r.den === 0 && r.undefinedShare),
      );
      assert.ok(
        analyse(survey, {
          ...view,
          filter: "c2",
          value: "North",
        }).records.every((r) => (r.groupValue ?? r.group) === "North"),
      );
    }
  }
  // Existing projects stored only the choices that occurred in the export.
  first.levels = ["Agree", "Fully agree"];
  restoreSurveyScales(survey);
  assert.deepEqual(first.levels, scale);
  // A student's revised order takes precedence everywhere, including the bot's shared scale.
  for (const field of [first, second]) {
    field.type = "ordered";
    field.levels = [...scale].reverse();
  }
  assert.deepEqual(optionLevels(first), [...scale].reverse());
  for (const view of views) {
    const a = analyse(survey, view);
    assert.deepEqual(
      [...new Set(a.records.map((r) => r.label))],
      [...scale].reverse(),
    );
    if (a.surveyProfile)
      assert.deepEqual(a.surveyProfile.levels, [...scale].reverse());
  }
});

test("response-only files order partial ordinal vocabularies without inventing options and preserve them under a filter", async () => {
  const { analyse } = await import("../src/analysis.js");
  const survey = makeTable(
    [
      ["Question", "Area"],
      ["Fully agree", "A"],
      ["Disagree", "B"],
      ["Somewhat agree", "B"],
      ["Agree", "A"],
    ],
    "Response export",
  );
  const a = analyse(survey, {
    task: "one",
    chart: "bars",
    x: "c0",
    measure: "percent",
    filter: "c1",
    value: "A",
  });
  assert.deepEqual(
    a.records.map((r) => [r.label, r.n, r.den]),
    [
      ["Disagree", 0, 2],
      ["Somewhat agree", 0, 2],
      ["Agree", 1, 2],
      ["Fully agree", 1, 2],
    ],
  );
});

test("an entirely unanswered question keeps its declared options and does not turn a missing denominator into zero per cent", async () => {
  const { analyse } = await import("../src/analysis.js");
  const { labelledSurvey } = await import("../src/survey-labels.js");
  const d = makeTable(
    [
      ["Q1", "Site"],
      ["", "North"],
      ["", "South"],
    ],
    "Sample",
  );
  const decl = {
    Element: "SQ",
    Payload: {
      QuestionID: "Q1",
      QuestionText: "Service",
      QuestionType: "MC",
      Selector: "SAVR",
      ChoiceOrder: [2, 1],
      Choices: { 1: { Display: "Never" }, 2: { Display: "Always" } },
    },
  };
  const { copy, decoded } = labelledSurvey(d, { SurveyElements: [decl] });
  assert.equal(decoded, 1);
  const a = analyse(copy, {
    task: "one",
    chart: "bars",
    measure: "percent",
    x: "c0",
  });
  assert.deepEqual(
    a.records.map((r) => [r.label, r.n, r.den, r.undefinedShare]),
    [
      ["Always", 0, 0, true],
      ["Never", 0, 0, true],
    ],
  );
  assert.ok(copy.rows.every((r) => r.c0 === ""));
});

test("numeric questionnaire scores retain declared choices and order when the export codes are unambiguous", async () => {
  const { labelledSurvey } = await import("../src/survey-labels.js");
  const { optionLevels } = await import("../src/survey-answers.js");
  const q = {
    SurveyElements: [
      {
        Element: "SQ",
        Payload: {
          QuestionID: "Q1",
          QuestionText: "Rating",
          QuestionType: "MC",
          Selector: "SAVR",
          ChoiceOrder: [3, 2, 1],
          Choices: {
            1: { Display: "0" },
            2: { Display: "1" },
            3: { Display: "2" },
          },
        },
      },
    ],
  };
  const labelled = labelledSurvey(
    makeTable([["Q1"], ["3"], ["2"]], "Ratings"),
    q,
  );
  assert.equal(labelled.decoded, 1);
  assert.deepEqual(
    labelled.copy.rows.map((r) => r.c0),
    ["2", "1"],
  );
  assert.deepEqual(optionLevels(labelled.copy.fields[0]), ["2", "1", "0"]);
  const ambiguous = labelledSurvey(
    makeTable([["Q1"], ["1"], ["2"]], "Ambiguous"),
    q,
  );
  assert.equal(ambiguous.decoded, 0);
  assert.deepEqual(
    ambiguous.copy.rows.map((r) => r.c0),
    ["1", "2"],
  );
});

test("an empty declared group does not suppress differences between the groups with answers", async () => {
  const { categoricalPattern } = await import("../src/tutor-evidence.js");
  const groups = [
    { group: "North", label: "Agree", den: 3, n: 3 },
    { group: "South", label: "Agree", den: 2, n: 1 },
    { group: "West", label: "Agree", den: 0, n: 0 },
  ];
  const result = categoricalPattern(groups);
  assert.equal(result.groupsCompared, 2);
  assert.equal(result.largestObservedShareDifference.percentagePointGap, 50);
  assert.equal(categoricalPattern([groups[2]]), undefined);
});
