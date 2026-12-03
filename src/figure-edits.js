import { formatAnswerGrouping } from "./answer-option-groups.js";

// Presentation stays attached to the selected variables. The analysis and its
// evidence keys always retain the original responses, themes and quantities.
export function figureScope(v) {
  // Older saved views used the unqualified scope for interview counts/coverage.
  const measure = v.groupBy ? v.themeUnit : v.sourceMeasure;
  const themeProfile = v.task === "patterns" && v.patternMode === "sources";
  const withinPassages = measure === (v.groupBy ? "passages" : "percent");
  return JSON.stringify(
    [
      v.task,
      v.x,
      v.y,
      v.z,
      v.groupBy,
      v.items,
      v.patternMode,
      v.outcome,
      v.predictors,
      ...(v.chart === "profile" ? ["profile"] : []),
      ...(["overlap", "sequence"].includes(v.chart)
        ? [v.chart, v.filter, v.value]
        : []),
      ...(themeProfile && measure === "themeShare" ? ["themeShare"] : []),
      ...(themeProfile && withinPassages ? ["passageShare"] : []),
      ...(v.groupBy &&
      v.patternMode === "separate" &&
      v.percentBase === "answer"
        ? ["answer"]
        : []),
    ].map((value) => value || null),
  );
}

export const selectedPanelsNote =
  "Showing {selected} of {total} visuals. Counts and percentages use the original analysis.";

export function answerGroupScope(analysis) {
  if (!analysis.answerGroupings?.length) return;
  return JSON.stringify(analysis.answerGroupings.map(({ fieldId, groups }) => [fieldId, groups]));
}

// Grouped multi-question figures edit the whole question/answer row; a
// single-question chart and an overlay edit the answer label directly.
export function figureAnswerLabel(analysis, named, label, question) {
  if (analysis.surveyDistribution && !analysis.surveyProfile) {
    const row = question + " · " + label;
    const shown = named("groups", row);
    return shown === row ? label : shown;
  }
  return named("labels", label);
}

export function figureGroupingNote(analysis, named) {
  if (!analysis.answerGroupings?.length) return;
  return formatAnswerGrouping(
    analysis.answerGroupings, analysis.selectedLabels,
    (label, field) => field.split
      ? named(analysis.boxPlot ? "labels" : analysis.groupLabel ? "subgroups" : "groups", label)
      : analysis.matrixAxes?.[0] === field.question
        ? named("groups", label)
        : figureAnswerLabel(analysis, named, label, field.question),
    (question) => named("questions", question),
  );
}

// A deliberately blank note stays hidden. A rewritten note containing sample
// details is valid only while its underlying automatically generated text agrees.
export function figureNote(edits, key, original, basis) {
  const saved = edits?.notes?.[key];
  return saved &&
    typeof saved.value === "string" &&
    (saved.value === "" ||
      (saved.original === original && saved.basis === basis))
    ? saved.value
    : original;
}

export function figureParts(a, v) {
  const rows = a.records || [];
  const dimensions = [];
  function add(key, title, values, reorder = true) {
    const keys = [...new Set(values.filter((k) => k != null && k !== ""))];
    if (keys.length)
      dimensions.push({
        key,
        title,
        keys,
        reorder: reorder && keys.length > 1,
      });
  }
  if (a.surveyProfile) {
    add("questions", "Question names", a.selectedLabels);
    add(
      "labels",
      "Answer options",
      a.surveyProfile.levels,
      !a.surveyProfile.ordered,
    );
    if (a.groupLabel)
      add(
        "subgroups",
        "Group names",
        a.groupSizes.map((g) => g.group),
      );
  } else if (a.interviewMap)
    add(
      "groups",
      "Theme names",
      rows.map((r) => r.group),
    );
  else if (["line", "scatter"].includes(v.chart))
    add(
      "series",
      "Lines and legend",
      (a.points || []).map((p) => p.g),
    );
  else if (v.chart === "model" && !a.numericalPredictor)
    add(
      "predictions",
      "Categories on the horizontal axis",
      (a.predictions || []).map((p) => p.label),
    );
  else if (v.chart === "excerpts") {
    add(
      "sources",
      "Source names",
      (a.excerpt || []).map((p) => p.source),
      false,
    );
    add(
      "codes",
      "Theme names",
      (a.excerpt || []).flatMap((p) => p.codes || []),
      false,
    );
  } else if (v.task === "words") {
    add(
      "words",
      "Word labels",
      rows.map((r) => r.label),
      false,
    );
    add(
      "headers",
      "Column headings",
      ["Word", "Occurrences", "Passages", a.sourcesLabel],
      false,
    );
  } else if (v.chart === "cumulative") {
    add(
      "groups",
      "Group panels",
      rows.map((r) => r.group),
    );
  } else if (a.groupedHistogram) {
    add("labels", "Score ranges", rows.map((r) => r.label), false);
  } else if (!["hist", "density"].includes(v.chart)) {
    if (a.groupLabel) {
      if (a.surveyDistribution)
        add("questions", "Question headings", a.selectedLabels || [], false);
      add(
        "groups",
        a.themeComparison
          ? "Theme names"
          : a.surveyDistribution
            ? "Answer rows (question · answer)"
            : "Row headings",
        rows.map((r) => r.group),
      );
      add(
        "subgroups",
        a.themeComparison ? "Interview groups" : "Subgroups",
        rows.map((r) => r.groupValue),
      );
    } else {
      add(
        "labels",
        a.themeComparison
          ? "Theme names"
          : v.chart === "box"
            ? "Group labels"
            : "Category labels",
        rows.map((r) => r.label),
      );
      if (v.chart !== "box")
        add(
          "groups",
          a.themeComparison ? "Interview names" : "Group or series names",
          rows.map((r) => r.group),
        );
    }
    if (
      v.task === "patterns" &&
      v.patternMode === "together" &&
      v.chart !== "grid"
    )
      add("questions", "Question headings", a.selectedLabels || [], false);
  }
  return dimensions;
}

export function figurePresentation(a, v, editing = false) {
  if (!editing && (!v.figureEdits || v.figureEdits.scope !== figureScope(v)))
    return {
      named: (_kind, name) => name,
      field: (_key, fallback) => fallback,
      order: (_kind, keys) => keys,
      records: a.records || [],
    };
  const edits = v.figureEdits?.scope === figureScope(v) ? v.figureEdits : {};
  const dimensions = figureParts(a, v);
  const aliases = new Map(),
    ranks = new Map();
  const sameAnswers = edits.answerGroupScope === answerGroupScope(a);
  for (const { key, keys, reorder } of dimensions) {
    if (!sameAnswers && (key === "labels" || (key === "groups" && a.surveyDistribution)))
      continue;
    const setting = edits.dimensions?.[key];
    aliases.set(
      key,
      new Map(Array.isArray(setting?.names) ? setting.names : []),
    );
    if (reorder && Array.isArray(setting?.order) && setting.order.length) {
      const order = [...new Set([...setting.order, ...keys])];
      ranks.set(key, new Map(order.map((name, index) => [name, index])));
    }
  }
  const named = (kind, key) => aliases.get(kind)?.get(key) || key;
  const field = (key, fallback) => {
    if (key === "axisY" && a.groupedHistogram && a.histogramAxisUnit !== a.unit)
      return edits.text?.histogramDensityAxis ?? fallback;
    const saved = edits.text?.[key];
    if (key === "axisY" && v.chart === "profile") {
      if (typeof edits.text?.profileAxisY === "string")
        return edits.text.profileAxisY;
      // Older project files stored the wording before the renderer added the unit.
      if (typeof saved === "string" && saved && !saved.includes("%"))
        return saved + " (%)";
    }
    return typeof saved === "string" ? saved : fallback;
  };
  const order = (kind, keys) => {
    const rank = ranks.get(kind);
    return rank ? [...keys].sort((a, b) => rank.get(a) - rank.get(b)) : keys;
  };
  let records = a.records || [];
  if (["labels", "groups", "subgroups"].some((kind) => ranks.has(kind))) {
    // Keep each heading and its rows together. Every cell retains its original
    // index for opening the source evidence after reordering.
    const cols = a.groupLabel
      ? [
          ["groups", "group"],
          ["subgroups", "groupValue"],
        ]
      : v.chart === "box"
        ? [["labels", "label"]]
        : [
            ["groups", "group"],
            ["labels", "label"],
          ];
    const criteria = cols.map(([key, prop]) => [
      prop,
      ranks.get(key) ||
        new Map(
          [...new Set(records.map((r) => r[prop]))].map((name, index) => [
            name,
            index,
          ]),
        ),
    ]);
    records = [...records].sort((a, b) => {
      for (const [prop, rank] of criteria) {
        const diff = rank.get(a[prop]) - rank.get(b[prop]);
        if (diff) return diff;
      }
      return 0;
    });
  }
  return { edits, dimensions, named, field, order, records };
}

// A filter can use a different question with the same answer text. Only use
// aliases belonging to the filtered variable, never a global string replacement.
export function filterDisplayValue(dataset, view, analysis) {
  const value = view.value;
  if (!view.figureEdits || !value) return value;
  let dimension;
  if (view.filter === view.groupBy) dimension = "subgroups";
  else if (dataset.kind === "text" && view.filter === "source") {
    if (view.chart === "excerpts") dimension = "sources";
    else if (view.task === "group" || view.patternMode === "sources")
      dimension = "groups";
    else if (view.task === "one") dimension = "labels";
  } else if (dataset.kind === "table") {
    if (view.task === "model" && view.filter === view.predictors?.[0])
      dimension = "predictions";
    else if (view.filter === view.z) dimension = "series";
    else if (view.filter === view.x) dimension = "labels";
    else if (view.filter === view.y)
      dimension = view.chart === "box" ? "labels" : "groups";
  }
  return dimension
    ? figurePresentation(analysis, view).named(dimension, value)
    : value;
}

// The model uses the first predictor for the editable horizontal categories.
// Other predictors may contain identically named levels and retain their labels.
export function modelDisplayTerm(term, model, view) {
  const prefix = model.predictor + " = ";
  if (!view.figureEdits || model.numericalPredictor || !term.startsWith(prefix))
    return term;
  const value = term.slice(prefix.length);
  const { named } = figurePresentation(model, view);
  const exact = named("predictions", value);
  if (exact !== value) return prefix + exact;
  const level = (model.predictions || [])
    .map((prediction) => prediction.label)
    .filter((label) => value.startsWith(label + " × "))
    .sort((a, b) => b.length - a.length)[0];
  return level
    ? prefix + named("predictions", level) + value.slice(level.length)
    : term;
}
