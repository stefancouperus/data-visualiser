import { defaultLineAppearance } from "./line-appearance.js";
import { includedInterview } from "./coding-passages.js";
import {
  hasAnswer,
  numericAnswer,
  choicesIn,
  optionLevels,
  isSingleAnswerField,
  groupingQuestionHint,
} from "./survey-answers.js";
import { patternSummary } from "./patterns.js";
import { comparisonGroups, surveySplitReader } from "./survey-grouping.js";
import { allCodes } from "./coding.js";
import { matchesExcerpt, originalPassages } from "./transcript-index.js";
import { wordCounts } from "./word-counts.js";
import { bin } from "d3";
import { wholeNumberExtent } from "./numeric-axis.js";
import { gapGroups } from "./survey-gap.js";
import { filteredRows } from "./import.js";
import { boxPlotSummary, supportsBoxPlot } from "./box-plot.js";
import { cumulativeAnswers } from "./survey-cumulative.js";
import { numericGrid } from "./survey-numeric-grid.js";
import {
  answerGroupingPlan,
  describeAnswerGrouping,
  groupedLevels,
} from "./answer-option-groups.js";
export const kinds = {
  bars: "Bar chart",
  dots: "Dot plot",
  gap: "Two-group gap plot",
  stack: "100% stacked bars",
  grid: "Heatmap",
  table: "Data table",
  hist: "Histogram",
  box: "Box plot",
  cumulative: "Cumulative percentage",
  scatter: "Scatterplot",
  density: "Response density heatmap",
  profile: "Overlay answer distributions",
  line: "Line chart",
  small: "Small multiples",
  presence: "Presence grid",
  overlap: "Label overlap map",
  sequence: "Labels through an interview",
  excerpts: "Read excerpts",
  model: "Fitted model",
};
export { allCodes };
export function newView(d) {
  if (d.kind === "text")
    return {
      x: d.openAnswers ? "" : allCodes(d)[0] || "",
      y: "",
      chart: allCodes(d).length ? "bars" : "excerpts",
      task: d.openAnswers && allCodes(d).length ? "themes" : "one",
      measure: d.openAnswers ? "sources" : "passages",
      title: "",
      style: "workshop",
      palette: "colour",
    };
  const fields = d.fields.filter((f) => f.type !== "metadata"),
    x =
      (d.qual &&
        fields.find(
          (f) =>
            f.levels.length > 1 &&
            ["category", "ordered", "number"].includes(f.type),
        )) ||
      fields[0] ||
      d.fields[0];
  return {
    x: x.id,
    y: "",
    chart:
      x.type === "number" ? "hist" : x.type === "text" ? "excerpts" : "bars",
    task: "one",
    measure: "count",
    title: "",
    style: "workshop",
    palette: "colour",
    lineAppearance: defaultLineAppearance(),
  };
}
function groupedHistogram(base, rows, field, view, plan) {
  const lookup = plan.lookups.get(field.id);
  const bins = plan.bins;
  const counts = new Map(bins.map(({ label }) => [label, 0]));
  let den = 0;
  for (const row of rows) {
    const raw = row[field.id];
    if (!Number.isFinite(numericAnswer(raw))) continue;
    const label = lookup.get(String(raw)) ?? String(raw);
    if (!counts.has(label))
      throw Error("The recorded scores have changed. Review the combined answer options.");
    counts.set(label, counts.get(label) + 1);
    den++;
  }
  const percent = view.measure === "percent";
  const width = bins[0].hi - bins[0].lo;
  const unequal = bins.some((b) => Math.abs((b.hi - b.lo) / width - 1) > 1e-9);
  const unit = percent ? "% of valid responses" : "Records";
  const records = bins.map((bin) => {
    const n = counts.get(bin.label);
    const value = percent && den ? 100 * n / den : n;
    return {
      ...bin, group: "", n, den, value,
      height: unequal ? value / (bin.hi - bin.lo) : value,
      ...(percent && !den && { undefinedShare: true }),
    };
  });
  let note = den + " valid numerical answers out of " + rows.length + " selected records.";
  if (unequal)
    note += " Bar widths vary. Each bar’s area and label show the " +
      (percent ? "percentage" : "count") + " for the whole range.";
  return describeAnswerGrouping({
    ...base, records, note, unit, groupedHistogram: true,
    histogramAxisUnit: unequal ? unit + " per unit on the score scale" : unit,
  }, plan);
}

export function analyse(d, v) {
  if (d.kind === "text" && v.task === "words") return wordCounts(d, v);
  if (v.chart === "gap" && (v.task !== "group" || d.kind !== "table"))
    throw Error(
      "Choose a survey question and a question that splits its answers into two groups.",
    );
  if (v.task === "patterns") return patternSummary(d, v);
  if (d.kind === "text") return qualitative(d, v);
  const f = (k) => d.fields.find((a) => a.id === k),
    x = f(v.x),
    y = f(v.y),
    z = f(v.z);
  if (!x) throw Error("Choose a variable.");
  if (x.roles?.includes("open") && (v.task !== "one" || v.chart !== "excerpts"))
    throw Error(
      "This question now contains written answers. Read the answers or code them into themes.",
    );
  if (
    (v.task !== "one" && y?.roles?.includes("open")) ||
    z?.roles?.includes("open") ||
    f(v.filter)?.roles?.includes("open")
  )
    throw Error(
      "Use a closed question to split or filter respondents. Open Written survey answers to compare themes.",
    );
  if (["group", "two"].includes(v.task) && !isSingleAnswerField(y))
    throw Error(groupingQuestionHint(y));
  if (["scatter", "line"].includes(v.chart) && v.z && !isSingleAnswerField(z))
    throw Error(
      groupingQuestionHint(z) +
        " You can also choose One series under Colour by.",
    );
  const rows = filteredRows(d, v);
  const base = {
    title: v.title || x.label + (y ? " by " + y.label : ""),
    series: "",
    x: x.label,
    xType: x.type,
    unit: d.unit === "response" ? "Responses" : d.unit + " records",
    n: rows.length,
    records: [],
    points: [],
    note: "",
    excerpt: [],
  };
  if (v.chart === "excerpts") {
    base.excerpt = rows
      .filter(
        (r) =>
          r[x.id] &&
          (!v.query || r[x.id].toLowerCase().includes(v.query.toLowerCase())),
      )
      .map((r) => ({ source: y ? r[y.id] : d.name, text: r[x.id], codes: [] }));
    base.note = base.excerpt.length + " written answers in this selection.";
    return base;
  }
  if (v.chart === "density") return numericGrid(base, rows, x, y, v);
  if (v.chart === "scatter" || v.chart === "line") {
    for (const row of rows) {
      const a =
        x.type === "date" ? Date.parse(row[x.id]) : numericAnswer(row[x.id]);
      const b = y ? numericAnswer(row[y.id]) : NaN;
      if (Number.isFinite(a) && Number.isFinite(b))
        base.points.push({ a, b, g: z ? row[z.id] : "" });
    }
    base.y = y?.label || "";
    base.date = x.type === "date";
    if (!base.date)
      base.integerXExtent = wholeNumberExtent(base.points, (p) => p.a, x);
    base.integerYExtent = wholeNumberExtent(base.points, (p) => p.b, y);
    base.note = base.points.length + " paired observations.";
    return base;
  }
  const plan = answerGroupingPlan(d, v);
  if (v.chart === "box" || v.chart === "cumulative") {
    if (v.chart === "cumulative" && !supportsBoxPlot(x, y, v.task))
      throw Error("Choose a numerical answer to see cumulative percentages.");
    const summary = v.chart === "box"
      ? boxPlotSummary(base, rows, v, x, y, d, plan)
      : cumulativeAnswers(base, rows, v, x, y, d, plan);
    return describeAnswerGrouping(summary, plan);
  }
  if (v.chart === "hist") {
    if (plan.bins) return groupedHistogram(base, rows, x, v, plan);
    const ns = rows.map((r) => numericAnswer(r[x.id])).filter(Number.isFinite);
    if (ns.length) {
      const observed = wholeNumberExtent(ns);
      const known = x.levels?.length
        ? wholeNumberExtent(x.levels, numericAnswer)
        : observed;
      const full = observed &&
        known && [
          Math.min(observed[0], known[0]),
          Math.max(observed[1], known[1]),
        ];
      const integerRange = full && (full[1] - full[0] < 12 ? full : observed);
      // On short whole-number scales each bar belongs to a single score.
      // Keep that scale when answers are filtered, including empty interior bars.
      let bins;
      if (
        integerRange &&
        integerRange[1] - integerRange[0] < 12 &&
        integerRange.every((n) => Math.abs(n) < 2 ** 52)
      ) {
        const [start, end] = integerRange;
        bins = Array.from({ length: end - start + 1 }, (_, i) => {
          const score = start + i;
          return {
            score,
            label: String(score),
            lo: score - 0.5,
            hi: score + 0.5,
            n: 0,
          };
        });
        for (const n of ns) bins[n - start].n++;
      } else {
        if (full) base.integerXExtent = observed;
        const intervals = bin().thresholds(
          Math.min(12, Math.ceil(Math.sqrt(ns.length))),
        )(ns);
        bins = intervals.map((b, i) => ({
          label:
            b.x0 === b.x1
              ? String(b.x0)
              : b.x0 + (i === intervals.length - 1 ? " to " : " to <") + b.x1,
          lo: b.x0,
          hi: b.x1,
          n: b.length,
        }));
      }
      base.records = bins.map((b) => ({
        ...b,
        group: "",
        den: ns.length,
        value: v.measure === "percent" ? (100 * b.n) / ns.length : b.n,
      }));
    }
    base.unit = v.measure === "percent" ? "% of valid responses" : "Records";
    base.note =
      ns.length +
      " valid numerical answers of " +
      rows.length +
      " selected records.";
    return base;
  }
  const cross = v.task !== "one" && y,
    multi = x.type === "multiple";
  const readGroup = surveySplitReader(d, v, plan);
  const gap = v.chart === "gap";
  const compare = gap ? gapGroups(d, v, rows, plan) : [];
  if (gap && !compare.length)
    throw Error(
      "A gap plot needs two different single-choice questions and exactly two groups with answers to both in this selection.",
    );
  const valid = rows.filter(
    (r) => hasAnswer(r, x) && (!cross || (r[y.id] != null && r[y.id] !== "")),
  );
  const tally = new Map(),
    observed = new Set();
  const lookup = plan.lookups.get(x.id);
  for (const group of compare) tally.set(group, { den: 0, counts: new Map() });
  for (const row of valid) {
    const group = readGroup(row);
    if (!tally.has(group)) tally.set(group, { den: 0, counts: new Map() });
    const entry = tally.get(group);
    entry.den++;
    for (const choice of choicesIn(row[x.id], x)) {
      observed.add(choice);
      const label = lookup?.get(choice) ?? choice;
      entry.counts.set(label, (entry.counts.get(label) || 0) + 1);
    }
  }
  const labels = groupedLevels(optionLevels(x, observed), lookup);
  const groupOrder = gap
    ? compare
    : cross
      ? comparisonGroups(y, new Set(tally.keys()), d, v, false, plan.lookups.get(y.id))
      : [""];
  if (groupOrder.length * labels.length > 20000)
    throw Error(
      "This comparison has over 20,000 cells. Choose a grouping question with fewer distinct answers or narrow the selection.",
    );
  const percentages = v.measure === "percent" || v.chart === "stack" || gap;
  for (const group of groupOrder) {
    const entry = tally.get(group);
    for (const label of labels) {
      const n = entry?.counts.get(label) || 0;
      const den = entry?.den || 0;
      base.records.push({
        group,
        label,
        n,
        den,
        value: percentages && den ? (100 * n) / den : n,
        ...(percentages && !den ? { undefinedShare: true } : {}),
      });
    }
  }
  base.unit = percentages
    ? d.unit === "response"
      ? "% of valid responses"
      : "% of valid " + d.unit + " records"
    : d.unit === "response"
      ? "Responses"
      : d.unit + " records";
  base.note =
    valid.length +
    " valid of " +
    rows.length +
    " selected " +
    d.unit +
    " records." +
    (multi && percentages ? " Multiple selections can exceed 100%." : "") +
    (cross && percentages
      ? " Percentages use the valid responses within each group."
      : "");
  if (gap)
    base.note +=
      " The line shows the gap between the two percentages for each answer.";
  return describeAnswerGrouping(base, plan);
}
function qualitative(d, v) {
  d = includedInterview(d);
  let sources = d.sources.filter(
    (s) =>
      !v.filter ||
      (v.filter === "source" ? s : d.metadata?.[s]?.[v.filter]) === v.value,
  );
  const bySource = new Map(
    sources.map((source) => [source, { total: 0, codes: new Map() }]),
  );
  const selected = originalPassages(
    d.passages.filter((p) => bySource.has(p.source)),
  );
  for (const p of selected) {
    const row = bySource.get(p.source);
    row.total++;
    for (const code of new Set(p.codes))
      row.codes.set(code, (row.codes.get(code) || 0) + 1);
  }
  const codes = allCodes(d);
  const base = {
    title:
      v.title ||
      (v.task === "two"
        ? "Code overlap"
        : v.task === "group"
          ? "Codes across sources"
          : v.x || "Written passages"),
    unit: v.measure === "sources" ? "Sources" : "Passages",
    n: sources.length,
    records: [],
    points: [],
    excerpt: [],
    note: "",
  };
  if (d.openAnswers && v.task === "themes") {
    base.title = v.title || "Themes in written answers";
    base.unit =
      v.measure === "percent"
        ? "% of respondents who wrote an answer"
        : "Respondents who mentioned the theme";
    const counts = new Map();
    for (const entry of bySource.values())
      for (const code of entry.codes.keys())
        counts.set(code, (counts.get(code) || 0) + 1);
    base.records = [...counts]
      .sort((a, b) => b[1] - a[1])
      .map(([label, n]) => ({
        label,
        group: "",
        n,
        den: sources.length,
        value: v.measure === "percent" ? (100 * n) / sources.length : n,
      }));
    const reviewed = new Set(
      selected.filter((p) => p.reviewed).map((p) => p.source),
    ).size;
    base.note =
      reviewed +
      " of " +
      sources.length +
      " written answers reviewed in this view. Each respondent counts once per applied theme and can mention several themes. Across the survey selection, " +
      d.openAnswers.answered +
      " of " +
      d.openAnswers.eligible +
      " respondents supplied text.";
    return base;
  }
  if (v.chart === "excerpts") {
    base.excerpt = selected.filter((p) => matchesExcerpt(p, v));
    base.note = base.excerpt.length + " passages shown.";
    return base;
  }
  if (v.task === "two") {
    let units = selected;
    if (v.measure === "sources")
      units = Array.from(bySource.values(), (row) => ({
        codes: [...row.codes.keys()],
      }));
    for (const [label, a, b] of [
      [v.x + " only", true, false],
      ["Both", true, true],
      [v.y + " only", false, true],
    ]) {
      const n = units.filter(
        (p) => p.codes.includes(v.x) === a && p.codes.includes(v.y) === b,
      ).length;
      base.records.push({ label, group: "", value: n, n });
    }
  } else if (v.task === "group") {
    base.unit =
      v.chart === "presence"
        ? "Presence (1 = present, 0 = absent)"
        : "Passages";
    if (sources.length * codes.length > 20000)
      throw Error(
        "This grid has over 20,000 cells. Narrow the selection to fewer sources.",
      );
    for (const source of sources)
      for (const code of codes) {
        const n = bySource.get(source).codes.get(code) || 0;
        base.records.push({
          label: code,
          group: source,
          n,
          value: v.chart === "presence" ? Number(n > 0) : n,
        });
      }
  } else
    for (const source of sources) {
      const row = bySource.get(source);
      const n = v.x ? row.codes.get(v.x) || 0 : row.total;
      base.records.push({
        label: source,
        group: "",
        n,
        value: v.measure === "sources" ? Number(n > 0) : n,
      });
    }
  if (v.x && v.task === "one") {
    base.themeCounts = {
      code: v.x,
      matchingPassages: base.records.reduce((n, r) => n + r.n, 0),
      interviewsWithCode: base.records.filter((r) => r.n > 0).length,
      listedInterviews: sources.length,
    };
  }
  base.note =
    sources.length +
    " listed sources · " +
    selected.filter((p) => p.reviewed).length +
    " of " +
    selected.length +
    " passages reviewed. Zero means no matching coded passage. A theme counts once per original passage, including labels on its quotations.";
  return base;
}
