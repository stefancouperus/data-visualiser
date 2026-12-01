import assert from "node:assert/strict";
import test from "node:test";
import { analyse } from "../src/analysis.js";
import { scopedInterviewReading } from "../src/interview-count-scope.js";
import { chartReadingOptions } from "../src/chart-reading.js";

const d = {
  kind: "text",
  sources: ["Cedar", "Riverside", "Cedar West"],
  interviews: { established: true },
  coding: { book: ["Cost", "Access"].map((label) => ({ label })) },
  metadata: {
    Cedar: { Area: "West" },
    Riverside: { Area: "East" },
    "Cedar West": { Area: "West" },
  },
  passages: [
    {
      id: "c",
      source: "Cedar",
      text: "A fare was due.",
      codes: [],
      codingIncluded: true,
    },
    {
      id: "cq",
      source: "Cedar",
      parent: "c",
      start: 2,
      text: "fare",
      codes: ["Cost"],
    },
    {
      id: "rq",
      source: "Riverside",
      text: "Do I have consent?",
      codes: ["Access"],
      codingIncluded: false,
    },
    {
      id: "r1",
      source: "Riverside",
      text: "First section ",
      turnId: "r",
      turnSection: 0,
      codes: ["Cost"],
      codingIncluded: true,
    },
    {
      id: "r2",
      source: "Riverside",
      text: "next section.",
      turnId: "r",
      turnSection: 1,
      codes: ["Access"],
      codingIncluded: true,
    },
    {
      id: "r3",
      source: "Riverside",
      text: "A second answer.",
      codes: ["Cost"],
      codingIncluded: true,
    },
    {
      id: "r4",
      source: "Riverside",
      text: "A third answer.",
      codes: [],
      codingIncluded: true,
    },
  ],
};
const view = {
  task: "patterns",
  patternMode: "passages",
  chart: "overlap",
  items: ["Cost", "Access"],
};
function read(question, settings = view, dataset = d) {
  const a = analyse(dataset, settings);
  const pending = scopedInterviewReading(dataset, settings, a, question);
  return chartReadingOptions(
    [{ ...a, settings, scopedInterviewReading: pending }],
    "count",
    question,
  )[0].options[0];
}
test("a named interview uses its included original answers and one count per turn", () => {
  assert.match(
    read("How many passages in Cedar were coded Cost?"),
    /Cedar.*1 of the 1 included original passage carried “Cost”/,
  );
  assert.match(
    read(
      "What percentage of the passages in the Riverside interview carried Cost?",
    ),
    /Riverside.*2 of the 3.*Cost.*66.7%/,
  );
  assert.match(
    read("What percentage of passages coded Cost came from Cedar?"),
    /Of the 3 included original passages carrying “Cost”, 1 came from “Cedar” \(33.3%\)/,
  );
  assert.match(
    read("How many passages in Riverside carried both Cost and Access?"),
    /Riverside.*1 of the 3.*both/,
  );
  assert.match(
    read("How many passages in Cedar West carried Cost?"),
    /no included original passages in “Cedar West”/,
  );
  assert.match(read("How many passages carried Cost?"), /3 of the 4/);
  const plain = { task: "one", chart: "bars", x: "Cost", measure: "passages" };
  assert.match(
    read("How many passages in Cedar were coded Cost?", plain),
    /Cedar.*1 of the 1/,
  );
  const filtered = { ...view, filter: "Area", value: "East" };
  assert.match(
    read("How many passages in Cedar were coded Cost?", filtered),
    /outside this figure/,
  );
  assert.match(
    read("How many passages in this interview carried Cost?", filtered),
    /Riverside.*2 of the 3/,
  );
  assert.match(
    read("How many passages in this interview carried Cost?"),
    /Which interview/,
  );
});
test("source matching refuses unknown names, dates, partial and ambiguous selections", () => {
  for (const ask of [
    "How many passages in Oak were coded Cost?",
    "How many passages from Cedar and Oak were coded Cost?",
    "How many passages in Riverside did not contain Cost?",
    "How many passages in Riverside mentioned Cost in 2024?",
    "How many passages in Cedar and Riverside were coded Cost?",
    "How many passages in Riverside carried Cost without Access?",
  ])
    assert.doesNotMatch(read(ask), /\d+ of the \d+/);
});

test("count choices follow the interview filter and a grouped figure offers its metadata groups", () => {
  const grouped = {
    ...view,
    patternMode: "sources",
    chart: "grid",
    groupBy: "Area",
    themeUnit: "passages",
  };
  const unknown = "How many passages in Uptown were coded Cost?";
  const reading = scopedInterviewReading(
    d,
    grouped,
    analyse(d, grouped),
    unknown,
  );
  assert.equal(reading.clarification.kind, "group");
  assert.deepEqual(
    new Set(reading.clarification.choices),
    new Set(["East", "West"]),
  );
  assert.match(
    read(unknown.replace("Uptown", "East"), grouped),
    /East.*2 of 3|2 of 3.*East/,
  );
  const filtered = { ...view, filter: "Area", value: "East" };
  const available = scopedInterviewReading(
    d,
    filtered,
    analyse(d, filtered),
    unknown,
  );
  assert.deepEqual(available.clarification.choices, ["Riverside"]);
  const qualifier = "How many passages in Uptown before 2020 were coded Cost?";
  assert.equal(
    scopedInterviewReading(d, filtered, analyse(d, filtered), qualifier)
      .clarification,
    undefined,
  );
  assert.equal(
    scopedInterviewReading(
      d,
      filtered,
      analyse(d, filtered),
      "How many passages were coded Cost in 2024?",
    ).clarification,
    undefined,
  );
});
test("honours source and unit on sequence and interview-level overlap maps", () => {
  const sequence = {
    ...view,
    chart: "sequence",
    filter: "source",
    value: "Riverside",
  };
  assert.match(
    read(
      "How many passages in Riverside had Cost at positions 2 to 3?",
      sequence,
    ),
    /1 of 2.*positions 2–3/,
  );
  assert.match(
    read("How many passages in Cedar had Cost at positions 2 to 3?", sequence),
    /outside/,
  );
  const iv = { ...view, patternMode: "interviews" };
  assert.match(
    read("How many interviews in Riverside carried Cost and Access?", iv),
    /1 of the 1 interview/,
  );
  assert.match(
    read("How many passages in Riverside were coded Cost?", iv),
    /counting unit/,
  );
});
