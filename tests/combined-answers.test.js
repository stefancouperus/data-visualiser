import assert from "node:assert/strict";
import test from "node:test";
import { makeTable } from "../src/import.js";
import {
  claimsCombinedCount,
  combinedAnswerRequest,
  combinedAnswerTotals,
} from "../src/combined-answers.js";

function survey() {
  const d = makeTable(
    [
      ["Street lighting", "Tram service", "District", "Status"],
      ["Agree", "Strongly agree", "Alder", "Keep"],
      ["Strongly agree", "Agree", "Alder", "Keep"],
      ["Disagree", "", "Alder", "Keep"],
      ["Agree", "Strongly agree", "Birch", "Keep"],
      ["Neutral", "Agree", "Birch", "Keep"],
      ["Neutral", "Agree", "", "Keep"],
      ["Agree", "Disagree", "Alder", "Preview"],
    ],
    "Local survey",
  );
  d.rules = [{ field: "c3", value: "Preview" }];
  return d;
}
const v = {
  task: "patterns",
  patternMode: "separate",
  items: ["c0", "c1"],
  groupBy: "c2",
  chart: "grid",
};
const prompt =
  "Across these two selected questions, what do most respondents agree on about lighting and trams? For each question give the number who agreed or strongly agreed, and the total who answered. Can you tell this from the data?";
test("counts follow visible answer names, recognise originals on request and clarify duplicate names", () => {
  const d = makeTable(
    [["Travel"], ["Walk"], ["Walk"], ["Bike"], ["Bus"], ["Car"]],
    "Travel choices",
  );
  const view = {
    task: "one", chart: "bars", x: "c0",
    answerGroups: { c0: [{ label: "Active", options: ["Walk", "Bike"] }] },
  };
  const renamed = (_field, answer) =>
    ({ Active: "Bus", Bus: "Public transport" })[answer] ?? answer;
  const count = (options, rename = renamed) =>
    combinedAnswerRequest(d, view, "How many chose " + options + "?", false, rename);
  assert.equal(count("Bus").results[0].n, 3);
  assert.equal(count("the original option Bus").results[0].n, 1);
  assert.equal(count("Public transport").results[0].n, 1);
  assert.equal(count("Bus or Car").results[0].n, 4);
  const duplicate = count("Bus", (_f, answer) => answer === "Active" ? "Bus" : answer);
  assert.match(duplicate.message, /same displayed name/);
  assert.equal(duplicate.results, undefined);
  const picked = combinedAnswerTotals(
    d, view, [{ field: "c0", answers: ["Active", "Bus"] }], false,
    "separate", (_f, answer) => answer === "Active" ? "Bus" : answer,
  );
  assert.equal(picked.results[0].n, 4);
  assert.deepEqual(picked.results[0].labels, ["Bus (Active)", "Bus"]);
});
test("each plotted outcome uses its own valid responses after project, grouping and view filters", () => {
  const d = survey();
  for (const percentBase of ["group", "answer"]) {
    const { results, message } = combinedAnswerRequest(
      d,
      { ...v, percentBase },
      prompt,
    );
    assert.deepEqual(
      results.map((r) => [r.n, r.den]),
      [
        [3, 5],
        [4, 4],
      ],
    );
    assert.match(message, /3 of 5 \(60%\)/);
    assert.match(message, /District/);
  }
  const filtered = combinedAnswerRequest(
    d,
    { ...v, filter: "c2", value: "Alder" },
    "How many chose Agree or Strongly agree?",
  );
  assert.deepEqual(
    filtered.results.map((r) => [r.n, r.den]),
    [
      [2, 3],
      [2, 2],
    ],
  );
  const single = combinedAnswerRequest(
    d,
    v,
    "How many chose Agree or Strongly agree for Street lighting?",
  );
  assert.deepEqual(
    single.results.map((r) => [r.field, r.n, r.den]),
    [["c0", 3, 5]],
  );
  const split = combinedAnswerRequest(
    d,
    v,
    "For each group, how many chose Agree or Strongly agree?",
  );
  assert.deepEqual(
    split.results.map((r) => [r.group, r.n, r.den]),
    [
      ["Alder", 2, 3],
      ["Alder", 2, 2],
      ["Birch", 1, 2],
      ["Birch", 2, 2],
    ],
  );
});
test("arbitrary project labels and checkbox unions count each row once and include recorded zero-choice answers", () => {
  const d = makeTable(
    [
      ["Options", "Status"],
      ["Rood;Blauw", "Keep"],
      ["Blauw", "Keep"],
      ["Groen", "Keep"],
      ["", "Keep"],
      ["", "Keep"],
    ],
    "Kleuren",
  );
  Object.assign(d.fields[0], {
    type: "multiple",
    levels: ["Rood", "Blauw", "Groen", "Geel"],
    separator: ";",
    checkboxIndicators: [],
  });
  d.rows[4].c0 = null;
  const view = { task: "one", x: "c0", chart: "bars" };
  const res = combinedAnswerRequest(
    d,
    view,
    "What percentage picked Rood or Blauw?",
  );
  assert.deepEqual(
    res.results.map((r) => [r.labels, r.n, r.den]),
    [[["Rood", "Blauw"], 2, 4]],
  );
  assert.match(
    combinedAnswerRequest(d, view, "How many chose Rood and Blauw?").message,
    /either option/,
  );
  assert.equal(
    combinedAnswerRequest(d, view, "Count Rood or Blauw or unknown").results,
    undefined,
  );
  const noBase = combinedAnswerTotals(
    d,
    { ...view, filter: "c1", value: "absent" },
    [{ field: "c0", answers: ["Rood", "Blauw"] }],
  );
  assert.match(noBase.message, /No valid answers/);
  assert.doesNotMatch(noBase.message, /0%/);
});
test("requests for an unconfirmed subgroup, different operation or unspecified scale do not silently return pooled numbers", () => {
  const d = survey();
  for (const q of [
    "How many cat lovers chose Agree or Strongly agree?",
    "How many First-year respondents chose Agree or Strongly agree?",
    "Among residents of Durham, how many chose Agree or Strongly agree?",
    "How many respondents did not choose Agree or Strongly agree?",
    "How many chose Agree or Strongly agree or definitely?",
    "How many chose Agree, Strongly agree and Uncertain?",
    "What was total agreement?",
  ])
    assert.equal(combinedAnswerRequest(d, v, q)?.results, undefined, q);
  assert.equal(
    combinedAnswerRequest(
      d,
      v,
      "Draw a plot for people who chose Agree or Strongly agree",
    ),
    undefined,
  );
  assert.equal(
    combinedAnswerRequest(d, v, "How many respondents chose Disagree?"),
    undefined,
  );
});

test("a model-written combined count is recognised even when the student used different wording", () => {
  const d = survey();
  assert.equal(
    claimsCombinedCount(
      d,
      v,
      "7 of 11 respondents selected 'Agree' or ‘Strongly agree’.",
    ),
    true,
  );
  assert.equal(
    claimsCombinedCount(
      d,
      v,
      "3 respondents chose Agree and 1 chose Strongly agree.",
    ),
    false,
  );
  assert.equal(
    claimsCombinedCount(d, v, "A table would help you compare answers."),
    false,
  );
  assert.deepEqual(
    combinedAnswerRequest(
      d,
      v,
      "How many selected 'Agree' or ‘Strongly agree’?",
    ).results.map((r) => r.n),
    [3, 4],
  );
});

test("the bot distinguishes a plotted category from its original answers and counts mixed requests once", () => {
  const d = survey();
  const view = {
    ...v,
    answerGroups: {
      c0: [{ label: "Agree", options: ["Agree", "Strongly agree"] }],
    },
  };
  const ask = (answers) =>
    combinedAnswerRequest(
      d,
      view,
      "For Street lighting, how many chose " + answers + "?",
    );
  assert.deepEqual(
    ask("Agree or Strongly agree").results.map((r) => [r.n, r.den]),
    [[3, 5]],
  );
  assert.deepEqual(
    ask("Agree").results.map((r) => [r.n, r.den]),
    [[3, 5]],
  );
  assert.deepEqual(
    ask("Strongly agree").results.map((r) => [r.n, r.den]),
    [[1, 5]],
  );
  assert.deepEqual(
    ask("the original option Agree").results.map((r) => [r.n, r.den]),
    [[2, 5]],
  );
  assert.match(
    ask("Agree").message,
    /“Agree” includes “Agree” and “Strongly agree”/,
  );
  assert.equal(ask("Agree or unknown").results, undefined);
  assert.equal(ask("Agree in Birch"), undefined);
  assert.ok(
    claimsCombinedCount(
      d,
      view,
      "999 respondents chose Agree or Strongly agree.",
    ),
  );
});

test("manual category names, their component travel modes and unrelated original options can be combined", () => {
  const d = makeTable(
    [
      ["Travel mode", "Area"],
      ["Bicycle", "East"],
      ["Bicycle", "East"],
      ["Walk", "West"],
      ["Bus", "East"],
      ["Car", "West"],
      ["", "East"],
    ],
    "Travel",
  );
  const view = {
    task: "group",
    chart: "bars",
    x: "c0",
    y: "c1",
    answerGroups: {
      c0: [{ label: "Active travel", options: ["Bicycle", "Walk"] }],
    },
  };
  const ask = (q) => combinedAnswerRequest(d, view, q);
  assert.deepEqual(
    ask("How many chose Active travel or Bicycle?").results.map((r) => [
      r.n,
      r.den,
    ]),
    [[3, 5]],
  );
  assert.deepEqual(
    ask("How many chose Active travel or Bus?").results.map((r) => [
      r.n,
      r.den,
    ]),
    [[4, 5]],
  );
  assert.deepEqual(
    ask("How many chose Bicycle or Bus?").results.map((r) => [r.n, r.den]),
    [[3, 5]],
  );
  assert.deepEqual(
    ask("For each group, how many chose Active travel or Bicycle?").results.map(
      (r) => [r.group, r.n, r.den],
    ),
    [
      ["East", 2, 3],
      ["West", 1, 2],
    ],
  );
  assert.match(
    ask("How many chose Active travel?").message,
    /“Active travel” includes “Bicycle” and “Walk”/,
  );
  assert.equal(ask("How many chose Active travel or Tram?").results, undefined);
});
