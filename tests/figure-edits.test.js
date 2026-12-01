import assert from "node:assert/strict";
import test from "node:test";
import {
  figureNote,
  figureScope,
  figurePresentation,
} from "../src/figure-edits.js";

test("overlay axis titles retain legacy units and display new wording verbatim", () => {
  const v = { task: "patterns", chart: "profile", items: ["c0", "c1"] };
  function title(text) {
    const view = { ...v, figureEdits: { scope: figureScope(v), text } };
    return figurePresentation({ records: [] }, view).field(
      "axisY",
      "Percentage answering (%)",
    );
  }
  assert.equal(title({}), "Percentage answering (%)");
  assert.equal(title({ axisY: "Respondents" }), "Respondents (%)");
  assert.equal(title({ axisY: "Respondents (%)" }), "Respondents (%)");
  assert.equal(title({ profileAxisY: "Respondents" }), "Respondents");
  assert.equal(title({ profileAxisY: "" }), "");
});

test("rewritten figure notes track the data they described and intentionally cleared text stays cleared", () => {
  const view = { task: "one", chart: "bars", x: "c1" };
  const edits = {
    scope: figureScope(view),
    text: { title: "", unit: "" },
    notes: {
      footer: {
        original: "3 complete responses.",
        value: "All three responded.",
        basis: "East campus",
      },
      intro: { original: "Read the columns.", value: "" },
    },
  };
  const fields = figurePresentation(
    { records: [] },
    { ...view, figureEdits: edits },
  );
  assert.equal(fields.field("title", "An automatic title"), "");
  assert.equal(fields.field("unit", "Responses"), "");
  assert.equal(
    figureNote(fields.edits, "footer", "3 complete responses.", "East campus"),
    "All three responded.",
  );
  assert.equal(
    figureNote(fields.edits, "footer", "2 complete responses.", "East campus"),
    "2 complete responses.",
  );
  assert.equal(
    figureNote(fields.edits, "footer", "3 complete responses.", "West campus"),
    "3 complete responses.",
  );
  assert.equal(figureNote(fields.edits, "intro", "Read the rows."), "");
  const other = figurePresentation(
    { records: [] },
    { ...view, x: "c2", figureEdits: edits },
  );
  assert.equal(
    figureNote(other.edits, "intro", "Read the rows."),
    "Read the rows.",
  );
});

test("figure-only names and positions follow each original cell without changing analysis records or another question", () => {
  const view = { task: "group", x: "questionA", y: "cohort", chart: "bars" };
  const rows = ["A", "B"].flatMap((group) =>
    ["Yes", "No"].map((label) => ({ group, label, value: 1 })),
  );
  const analysis = { records: rows };
  view.figureEdits = {
    scope: figureScope(view),
    dimensions: {
      labels: { names: [["No", "No support"]], order: ["No", "Yes"] },
      groups: { names: [["B", "Second"]], order: ["B", "A"] },
    },
  };
  const edited = figurePresentation(analysis, view);
  assert.deepEqual(edited.records, [rows[3], rows[2], rows[1], rows[0]]);
  assert.deepEqual(
    analysis.records.map((r) => r.group + r.label),
    ["AYes", "ANo", "BYes", "BNo"],
  );
  assert.equal(edited.named("labels", edited.records[0].label), "No support");
  assert.equal(edited.named("groups", edited.records[0].group), "Second");
  const other = figurePresentation(analysis, { ...view, x: "questionB" });
  assert.equal(other.records, rows);
  assert.equal(other.named("labels", "No"), "No");
});

test("an edited line controls the series legend and leaves numerical points in their original series", () => {
  const view = {
    task: "two",
    chart: "line",
    x: "date",
    y: "count",
    z: "region",
  };
  const points = [
    { a: 3, b: 3, g: "A" },
    { a: 0, b: 1, g: "B" },
    { a: 2, b: 1, g: "A" },
  ];
  const analysis = { points, records: [], date: true };
  view.figureEdits = {
    scope: figureScope(view),
    dimensions: { series: { order: ["B", "A"], names: [["B", "Region two"]] } },
  };
  const presentation = figurePresentation(analysis, view, true);
  assert.deepEqual(
    presentation.dimensions.map((d) => d.key),
    ["series"],
  );
  assert.deepEqual(presentation.order("series", ["A", "B"]), ["B", "A"]);
  assert.deepEqual(analysis.points, points);
});

test("theme maps share one set of theme names across axes and keep the order of passages", () => {
  for (const chart of ["overlap", "sequence"]) {
    const view = {
      task: "patterns",
      chart,
      patternMode: "passages",
      items: ["Access", "Time"],
      filter: "source",
      value: "A",
    };
    const columns = chart === "overlap" ? view.items : ["First", "Second"];
    const records = view.items.flatMap((group) =>
      columns.map((label) => ({ group, label, n: 1, den: 2, value: 1 })),
    );
    const analysis = { interviewMap: chart, records };
    view.figureEdits = {
      scope: figureScope(view),
      dimensions: {
        groups: { names: [["Time", "Timing"]], order: ["Time", "Access"] },
      },
    };
    const result = figurePresentation(analysis, view, true);
    assert.deepEqual(
      result.dimensions.map((d) => [d.title, d.keys]),
      [["Theme names", view.items]],
    );
    assert.equal(result.named("groups", "Time"), "Timing");
    assert.deepEqual(result.order("groups", view.items), ["Time", "Access"]);
    assert.deepEqual(
      result.records.filter((r) => r.group === "Time").map((r) => r.label),
      columns,
    );
    for (const changed of [
      { chart: "bars" },
      { chart: chart === "sequence" ? "overlap" : "sequence" },
      { filter: "Role" },
      { value: "B" },
    ]) {
      const changedView = { ...view, ...changed };
      assert.notEqual(figureScope(changedView), figureScope(view));
      assert.equal(
        figurePresentation(analysis, changedView).named("groups", "Time"),
        "Time",
      );
    }
  }
});
