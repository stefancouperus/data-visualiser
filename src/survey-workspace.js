// The working selection belongs to the survey, independent of its two figures.
// Keep the original table intact for import settings, project exports and historical figures.
import { supportsBoxPlot } from "./box-plot.js";
import { newView } from "./analysis.js";
import { markSurveyHistory } from "./tutor-history.js";
import { groupChoices, patternChoices, selectionLimit } from "./patterns.js";
import { usesOriginalAnswers } from "./answer-option-groups.js";

export const surveyFields = (d) =>
  d.fields.filter((f) => f.type !== "metadata");
function validIds(d, ids) {
  const valid = new Set(surveyFields(d).map((f) => f.id));
  return [
    ...new Set(Array.isArray(ids) ? ids.filter((id) => valid.has(id)) : []),
  ];
}
// A role or data-type change can alter the first figure even with the same
// question IDs, for example when an outcome becomes the grouping question.
function questionSettings(d, fields) {
  const selected = new Set(fields);
  return JSON.stringify(
    d.fields
      .filter((f) => selected.has(f.id))
      .map((f) => [f.id, f.type, [...(f.roles || [])].sort()]),
  );
}
export const viewQuestions = (v) =>
  [
    v?.x,
    v?.y,
    v?.z,
    v?.groupBy,
    v?.filter,
    v?.outcome,
    ...(v?.items || []),
    ...(v?.predictors || []),
  ].filter(Boolean);

export function startSurveyWorkspace(d) {
  return (d.surveyWorkspace ||= {
    stage: "questions",
    fields: [],
    draftFields: [],
  });
}
export const isSurveyGoalStage = (project, dataset) =>
  dataset?.kind === "table" && dataset.surveyWorkspace?.stage === "goal";
export function confirmSurveyGoal(project, id) {
  const d = project.datasets.find((ds) => ds.id === id);
  if (d?.kind === "table") startSurveyWorkspace(d).stage = "questions";
}
export function restoreSurveyWorkspace(p, d) {
  if (d?.kind !== "table" || d.purpose === "participant-information") return;
  if (!d.surveyWorkspace) {
    if (!p.confirmed?.includes(d.id)) return;
    // Older projects have no shortlist. Keep the questions behind their current figures.
    const views = p.active === d.id ? p.views : p.workingViews?.[d.id]?.views;
    const fields = validIds(d, (views || []).flatMap(viewQuestions));
    d.surveyWorkspace = {
      stage: fields.length ? "visual" : "questions",
      fields,
      draftFields: [...fields],
      questionSettings: questionSettings(d, fields),
    };
    return;
  }
  const state = d.surveyWorkspace;
  // Projects saved before survey-wide combinations kept them on the figure.
  const views = p.active === d.id ? p.views : p.workingViews?.[d.id]?.views;
  if (!state.answerGroups && views?.[0]?.answerGroups)
    state.answerGroups = structuredClone(views[0].answerGroups);
  if (
    !["goal", "questions", "visual"].includes(state.stage) ||
    !Array.isArray(state.fields) ||
    (state.draftFields != null && !Array.isArray(state.draftFields))
  )
    throw Error(
      "This saved survey has an unreadable question selection. Open another project copy.",
    );
  // Older uploads opened the goal screen by default. Keep explicitly started
  // or drafted goals, but let untouched imports resume at their questions.
  if (state.stage === "goal" && !p.manualGoalEntry && !p.goalDraft)
    state.stage = "questions";
  state.fields = validIds(d, state.fields);
  state.draftFields = validIds(d, state.draftFields ?? state.fields);
  state.questionSettings ??= questionSettings(d, state.fields);
  if (!state.fields.length && state.stage === "visual")
    state.stage = "questions";
  if (state.fields.length && state.stage === "visual") {
    for (const [i, v] of (views || []).entries()) {
      if (viewQuestions(v).some((id) => !state.fields.includes(id)))
        views[i] = initialView(scopedSurvey(d), state.answerGroups ?? v.answerGroups);
    }
  }
}

const scopedTables = new WeakMap();
export function scopedSurvey(d) {
  if (d?.kind !== "table" || !d.surveyWorkspace?.fields?.length) return d;
  const ids = d.surveyWorkspace.fields;
  let scoped = scopedTables.get(d);
  if (scoped?.ids !== ids || scoped.original !== d.fields) {
    const byId = new Map(surveyFields(d).map((f) => [f.id, f]));
    const fields = ids.map((id) => byId.get(id)).filter(Boolean);
    scoped = { ids, original: d.fields, table: { ...d, fields } };
    scopedTables.set(d, scoped);
  }
  // Import exclusions continue to apply even when that field is hidden.
  Object.assign(scoped.table, d, {
    fields: scoped.table.fields,
    eligibilityFields: d.fields,
  });
  return scoped.table;
}

// Saved figures own their mappings. Update the survey defaults only for
// questions edited here, even when the student is revisiting an older figure.
export function updateAnswerGroups(target, previous = {}, next) {
  const groups = new Map(Object.entries(target ?? previous));
  for (const id of new Set([...Object.keys(previous), ...Object.keys(next)])) {
    if (JSON.stringify(previous[id]) === JSON.stringify(next[id])) continue;
    if (next[id]?.length) groups.set(id, structuredClone(next[id]));
    else groups.delete(id);
  }
  return Object.fromEntries(groups);
}

export function withSurveyGroups(d, view, groups) {
  if (!groups || !Object.keys(groups).length) return view;
  view.answerGroups = structuredClone(groups);
  if (usesOriginalAnswers(d, view))
    view.chart = view.task === "one" ? "bars" : "grid";
  return view;
}

function initialView(d, groups) {
  return withSurveyGroups(d, startingSelection(d, { answerGroups: groups }), groups);
}

function startingSelection(d, settings) {
  const v = newView(d);
  const patterns = new Set(patternChoices(d, settings).map(([id]) => id));
  const outcomes = d.fields.filter((f) => f.roles?.includes("outcome"));
  const groups = new Set(groupChoices(d, [], settings).map(([id]) => id));
  const grouping =
    d.fields.find(
      (f) =>
        groups.has(f.id) &&
        f.roles?.includes("grouping") &&
        !f.roles?.includes("outcome"),
    ) ||
    (outcomes.length &&
      d.fields.find(
        (f) =>
          groups.has(f.id) &&
          f.roles?.includes("explanatory") &&
          !f.roles?.includes("outcome"),
      ));
  const group = grouping?.id;
  const primary = outcomes[0] || d.fields.find((f) => f.id !== group);
  if (
    outcomes.length === 1 &&
    primary.type === "number" &&
    grouping?.type === "number" &&
    !grouping.roles.includes("grouping")
  )
    return { ...v, task: "two", x: group, y: primary.id, chart: "scatter" };
  if (
    primary &&
    group &&
    (outcomes.length === 1 || d.fields.length === 2) &&
    supportsBoxPlot(primary, grouping, "group")
  )
    return { ...v, x: primary.id, y: group, task: "group", chart: "box" };
  if (
    !group &&
    d.fields.length === 2 &&
    d.fields.every((f) => f.type === "number")
  )
    return {
      ...v,
      task: "two",
      x: d.fields[0].id,
      y: d.fields[1].id,
      chart: "scatter",
    };
  const items = (outcomes.length ? outcomes : d.fields)
    .filter((f) => patterns.has(f.id) && f.id !== group)
    .map((f) => f.id)
    .slice(0, selectionLimit);
  if (items.length && (items.length > 1 || group))
    return {
      ...v,
      task: "patterns",
      x: items[0],
      items,
      patternMode: "separate",
      groupBy: group || "",
      percentBase: "group",
      chart: group ? "grid" : "bars",
    };
  const target =
    outcomes[0] || d.fields.find((f) => f.id !== group) || d.fields[0];
  const single = newView({ ...d, fields: [target] });
  return single;
}

export function matchesSurveySelection(d, fields) {
  const state = d.surveyWorkspace;
  return (
    !!state?.fields.length &&
    fields.length === state.fields.length &&
    fields.every((id) => state.fields.includes(id)) &&
    (state.questionSettings == null ||
      state.questionSettings === questionSettings(d, fields))
  );
}

export function confirmSurveyFields(
  p,
  d,
  requested,
  { keepViews = false } = {},
) {
  const fields = validIds(d, requested);
  if (!fields.length)
    throw Error("Choose at least one survey question to visualise.");
  const state = startSurveyWorkspace(d);
  const settings = questionSettings(d, fields);
  const changed = !matchesSurveySelection(d, fields);
  Object.assign(state, {
    stage: "visual",
    fields,
    draftFields: [...fields],
    questionSettings: settings,
  });
  if (p.tutorHistory) {
    const record = (p.tutorHistory[d.id] ??= { activity: [], messages: [] });
    markSurveyHistory(record, fields);
  }
  const scoped = scopedSurvey(d);
  if (!keepViews && changed) {
    const previous = p.active === d.id ? p.views?.[0] : p.workingViews?.[d.id]?.views?.[0];
    const first = initialView(scoped, state.answerGroups ?? previous?.answerGroups);
    // The first plot should reflect the new choice. Keep saved figures as snapshots.
    p.views = [first, structuredClone(first)];
    p.comparisonStarted = false;
  }
  return scoped;
}
