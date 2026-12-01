import test from "node:test";
import assert from "node:assert/strict";
import { analyse } from "../src/analysis.js";
import { makeTable } from "../src/import.js";
import {
  chartReadingIntent,
  chartReadingOptions,
} from "../src/chart-reading.js";
import { combinedAnswerRequest } from "../src/combined-answers.js";

const fields = [
  "Local experts should advise the council or assembly",
  "The council should not close parks",
  "Campus",
];
const d = makeTable(
  [
    fields,
    ["Agree", "Disagree", "West"],
    ["Agree", "Agree", "West"],
    ["Disagree", "Agree", "West"],
    ["", "Agree", "West"],
    ["Disagree", "Disagree", "East"],
  ],
  "Survey",
);
const v = {
  task: "patterns",
  patternMode: "separate",
  items: ["c0", "c1"],
  groupBy: "c2",
  chart: "grid",
};
const read = (question, settings = v) =>
  chartReadingOptions(
    [{ ...analyse(d, settings), settings }],
    "count",
    question,
  )[0].options[0];

test("count requests match a complete question or unique shorthand and use the complement of valid answers", () => {
  for (const q of [
    "How many people who prefer West did not choose “Disagree” for “" +
      fields[0] +
      "”?",
    "Could you please tell me how many respondents in West didn't select Disagree for the experts question?",
    "Roughly what share of West did not choose Disagree on the experts item?",
  ]) {
    assert.equal(chartReadingIntent(q), "count");
    assert.equal(combinedAnswerRequest(d, v, q), undefined);
    assert.match(
      read(q),
      /West.*, 2 of 3.*did not choose.*Disagree.*Local experts/,
    );
    assert.doesNotMatch(read(q), /East|close parks/);
    assert.match(read(q, { ...v, percentBase: "answer" }), /West.*, 2 of 3/);
  }
  assert.match(
    read('How many respondents in East chose Agree for "' + fields[1] + '"?'),
    /0 of 1.*chose.*Agree.*parks/,
  );
  assert.match(
    read(
      "How many respondents did not choose Agree for the experts question?",
      { ...v, groupBy: "" },
    ),
    /2 of 4.*did not choose.*Agree/,
  );
  for (const q of [
    "How many people should I interview?",
    "How many questions can we use?",
  ])
    assert.equal(chartReadingIntent(q), "");
});

test("unknown or conflicting scope cannot return a numerical answer about another group or item", () => {
  for (const q of [
    "How many in North chose Agree for the experts question?",
    "How many in West or North chose Agree for the experts question?",
    "How many in West chose Agree for the council question?",
    "How many younger people in West chose Agree for the experts question?",
    "How many in West chose Agree for the weather question?",
    "How many people outside West chose Agree for the experts question?",
    "How many in West did not always choose Agree for the experts question?",
  ]) {
    const reply = read(q);
    assert.match(reply, /could not verify/);
    assert.doesNotMatch(reply, /\d+ of \d+/);
  }
  const one = {
    task: "group",
    x: "c0",
    y: "c2",
    chart: "bars",
    measure: "count",
  };
  const a = analyse(d, one);
  const returned = chartReadingOptions(
    [{ ...a, categoricalPattern: {}, settings: one }],
    "count",
    "How many in North chose Agree?",
  )[0].options[0];
  assert.match(returned, /could not verify/);
});
