import assert from "node:assert/strict";
import test from "node:test";
import {
  chartReadingIntent,
  chartReadingOptions,
} from "../src/chart-reading.js";
import {
  interviewInsights,
  interviewPatternSuggestion,
} from "../src/interview-insights.js";
import { canSpotInterviewPatterns } from "../src/interviews.js";
import { interviewMap } from "../src/interview-maps.js";

function map(chart, sources = ["Nina"], countInterviews = false) {
  const codes = [
    ["A", "B", "C"],
    ["A", "C"],
    ["B", "C"],
    ["A", "B"],
  ];
  const d = {
    kind: "text",
    sources,
    passages: codes.map((labels, i) => ({
      codes: labels,
      reviewed: true,
      source: sources[i % sources.length],
    })),
  };
  const view = {
    task: "patterns",
    patternMode: countInterviews ? "interviews" : "passages",
    chart,
    items: ["A", "B", "C"],
  };
  assert.equal(canSpotInterviewPatterns(d, view), true);
  const summary = { ...interviewMap(d, view, view.items), settings: view };
  return summary;
}
const read = (v, text, intent = "count") =>
  chartReadingOptions([v], intent, text)[0].options[0];

test("overlap readings omit diagonal totals, count each pair once and state ties", () => {
  const view = map("overlap");
  const insights = interviewInsights(view);
  assert.match(
    insights.facts[0],
    /2 of the 4 included original passages carried both “A” and “B”/,
  );
  assert.match(insights.facts[0], /3 tied/);
  assert.equal(
    chartReadingIntent("How many included original passages carried A and C?"),
    "count",
  );
  assert.match(
    read(view, "How many passages carried both A and C?"),
    /2 of the 4.*both “A” and “C”/,
  );
  assert.match(read(view, "How many passages carried C?"), /3 of the 4.*“C”/);
  assert.match(
    read(view, "How many interviews had both A and B?"),
    /could not verify/,
  );
  assert.match(
    read(view, "How many passages had either A or B?"),
    /could not verify/,
  );
  assert.match(
    read(view, "How many passages had A and Unlisted?"),
    /could not verify/,
  );
  assert.match(
    read(view, "What percentage of passages carried both A and C?"),
    /That is 50%/,
  );
  const nested = {
    ...view,
    selectedLabels: ["Access", "Digital access"],
    records: [
      { group: "Access", label: "Access", n: 1, den: 4 },
      { group: "Digital access", label: "Digital access", n: 2, den: 4 },
      { group: "Access", label: "Digital access", n: 0, den: 4 },
      { group: "Digital access", label: "Access", n: 0, den: 4 },
    ],
  };
  assert.match(
    read(nested, "How many passages carried Digital access?"),
    /2 of the 4 included original passages carried “Digital access”/,
  );
  const message = interviewPatternSuggestion(view, "overlap", []).message;
  assert.match(message, /Select a cell.*both labels/);
  const noPair = {
    ...view,
    records: view.records.map((r) => ({
      ...r,
      n: r.group === r.label ? r.n : 0,
    })),
  };
  assert.match(
    read(noPair, "", "explain"),
    /None of the 4 included original passages/,
  );
  const clipped = {
    ...view,
    records: view.records.slice(0, 1),
    recordsTotal: view.records.length,
  };
  assert.match(
    read(clipped, "How many passages carried C?"),
    /could not verify/,
  );
});

test("map readings use displayed theme names while preserving original and ambiguous identities", () => {
  const view = {
    ...map("overlap"),
    mapLabelAliases: [
      ["A", "Access"],
      ["B", "Digital access"],
    ],
  };
  assert.match(
    read(view, "How many passages carried Digital access?"),
    /3 of the 4.*“Digital access”/,
  );
  assert.match(
    read(view, "How many passages carried A and B?"),
    /2 of the 4.*both “Access” and “Digital access”/,
  );
  assert.match(
    interviewInsights(view).facts[0],
    /both “Access” and “Digital access”/,
  );
  const seq = { ...map("sequence"), mapLabelAliases: [["A", "Changed name"]] };
  assert.match(
    read(seq, "How many passages carried Changed name?"),
    /“Changed name” was coded in 3 of 4/,
  );
  assert.match(
    read(
      { ...view, mapLabelAliases: [["B", "A"]] },
      "How many passages carried A?",
    ),
    /could not verify/,
  );
});

test("the interview-level overlap counts interviews even if the two labels occur in different answers", () => {
  const d = {
    kind: "text",
    sources: ["First", "Second"],
    passages: [
      { source: "First", codes: ["Time"] },
      { source: "First", codes: ["Access"] },
      { source: "Second", codes: ["Time"] },
    ],
  };
  const settings = {
    task: "patterns",
    patternMode: "interviews",
    chart: "overlap",
    items: ["Time", "Access"],
  };
  assert.equal(canSpotInterviewPatterns(d, settings), true);
  const result = { ...interviewMap(d, settings, settings.items), settings };
  assert.match(
    read(result, "How many interviews carried Time and Access?"),
    /1 of the 2 selected interviews carried both/,
  );
  assert.match(
    read(result, "How many passages carried Time and Access?"),
    /could not verify/,
  );
  const message = interviewPatternSuggestion(result, "overlap", []).message;
  assert.match(message, /may appear in different passages/);
  assert.doesNotMatch(message, /passages carrying both labels/);
});

test("sequence readings describe included passage positions and honour the width of each section", () => {
  const original = map("sequence");
  assert.match(
    read(original, "How many passages with A at positions 2 to 4?"),
    /“A” was coded in 2 of 3.*positions 2–4/,
  );
  assert.match(
    read(original, "How many passages with B before position 3?"),
    /could not verify/,
  );
  const d = {
    sources: ["A"],
    passages: Array.from({ length: 17 }, (_, i) => ({
      source: "A",
      codes: [i % 3 === 0 ? "Cost" : "Time"],
    })),
  };
  const summary = {
    ...interviewMap(d, { chart: "sequence", patternMode: "passages" }, [
      "Cost",
    ]),
    settings: { task: "patterns", chart: "sequence", items: ["Cost"] },
  };
  assert.match(
    read(summary, "How many passages were coded Cost?"),
    /“Cost” was coded in 6 of 17/,
  );
  assert.match(
    read(summary, "How many passages carried Cost at position 1?"),
    /could not verify/,
  );
  assert.match(
    read(summary, "How many passages carried Cost at positions 1–2?"),
    /1 of 2.*positions 1–2/,
  );
  const suggested = interviewPatternSuggestion(summary, "sequence", []);
  assert.match(suggested.message, /order of the imported passages/);
  assert.doesNotMatch(
    suggested.message,
    /changed|chronological|grew|rose|caused/i,
  );
  assert.deepEqual(interviewInsights({ ...summary, n: 0, records: [] }).facts, [
    "There are no included original passages in this selection.",
  ]);
});
