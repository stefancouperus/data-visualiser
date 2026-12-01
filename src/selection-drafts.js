import { allCodes, kinds } from "./analysis.js";
import { optionLevels } from "./survey-answers.js";

// Only the choices that the student can stage are portable. The confirmed
// figure remains the source of its title, styling, evidence and other settings.
const selectionKeys = [
  "task",
  "x",
  "y",
  "outcome",
  "positive",
  "predictors",
  "interaction",
  "items",
  "chart",
  "patternMode",
  "groupBy",
  "percentBase",
  "profileSeries",
  "themeUnit",
  "sourceMeasure",
  "filter",
  "value",
];
export const changedSelectionKeys = (base, view) =>
  selectionKeys.filter(
    (key) => JSON.stringify(base[key]) !== JSON.stringify(view[key]),
  );

export function storeSelectionDrafts(dataset, pending) {
  if (!dataset) return;
  if (!pending.size) {
    delete dataset.figureSelectionDrafts;
    return;
  }
  dataset.figureSelectionDrafts = [...pending].map(
    ([panel, { base, view }]) => ({
      panel,
      changes: Object.fromEntries(
        changedSelectionKeys(base, view).map((key) => [key, view[key] ?? null]),
      ),
    }),
  );
}

const valuesBySetting = {
  percentBase: ["group", "answer"],
  profileSeries: ["questions", "groups"],
  sourceMeasure: ["count", "percent", "themeShare"],
  themeUnit: ["interviews", "passages", "themeShare"],
};
function availableChoices(dataset, changes, base) {
  for (const [key, value] of Object.entries(changes)) {
    if (!selectionKeys.includes(key)) return false;
    if (value === null) continue;
    if (key === "items" || key === "predictors") {
      if (!Array.isArray(value) || !value.every((id) => typeof id === "string"))
        return false;
    } else if (
      key === "interaction"
        ? typeof value !== "boolean"
        : typeof value !== "string"
    )
      return false;
  }
  if (changes.chart && !Object.hasOwn(kinds, changes.chart)) return false;
  for (const [key, values] of Object.entries(valuesBySetting)) {
    if (changes[key] && !values.includes(changes[key])) return false;
  }
  const survey = dataset.kind === "table";
  const tasks = survey
    ? ["one", "two", "group", "patterns", "model"]
    : ["one", "two", "group", "patterns", "words", "themes"];
  if (changes.task && !tasks.includes(changes.task)) return false;
  if (
    changes.patternMode &&
    !(
      survey ? ["separate", "together"] : ["sources", "passages", "interviews"]
    ).includes(changes.patternMode)
  )
    return false;
  const filter = changes.filter ?? base.filter;
  const value = changes.value;
  const questions = [
    changes.x,
    changes.y,
    changes.outcome,
    ...(changes.items || []),
    ...(changes.predictors || []),
  ].filter(Boolean);
  const groups = [changes.groupBy, changes.filter].filter(Boolean);
  if (dataset.kind === "table") {
    const fields = new Set(
      dataset.surveyWorkspace?.fields?.length
        ? dataset.surveyWorkspace.fields
        : dataset.fields.filter((f) => f.type !== "metadata").map((f) => f.id),
    );
    if (
      value &&
      filter &&
      !optionLevels(
        dataset.fields.find((field) => field.id === filter),
      ).includes(value)
    )
      return false;
    return [...questions, ...groups].every((key) => fields.has(key));
  }
  if (dataset.kind !== "text") return false;
  const codes = new Set(allCodes(dataset));
  const metadata = new Set(
    Object.values(dataset.metadata || {}).flatMap(Object.keys),
  );
  if (
    value &&
    filter &&
    !(filter === "source"
      ? dataset.sources.includes(value)
      : Object.values(dataset.metadata || {}).some(
          (row) => String(row[filter] ?? "") === value,
        ))
  )
    return false;
  return (
    questions.every((key) => codes.has(key)) &&
    groups.every((key) => key === "source" || metadata.has(key))
  );
}

export function restoreSelectionDrafts(dataset, views, pending) {
  pending.clear();
  if (!Array.isArray(dataset?.figureSelectionDrafts)) return;
  for (const entry of dataset.figureSelectionDrafts.slice(0, 2)) {
    const { panel, changes } = entry || {};
    if (
      ![0, 1].includes(panel) ||
      !views[panel] ||
      !changes ||
      typeof changes !== "object" ||
      Array.isArray(changes) ||
      !availableChoices(dataset, changes, views[panel])
    )
      continue;
    const base = structuredClone(views[panel]);
    const view = structuredClone(base);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) delete view[key];
      else view[key] = value;
    }
    pending.set(panel, { base, view });
  }
}

// A different shortlist can produce a new initial chart. Keep the student's
// unfinished selection where the questions it uses are still available.
export function reconcileSelectionDrafts(dataset, views, pending) {
  for (const [panel, draft] of pending) {
    if (!changedSelectionKeys(draft.base, draft.view).length)
      pending.delete(panel);
    else {
      // Switching preview modes leaves earlier picker values in the confirmed
      // view. Only the controls used by this draft should constrain the shortlist.
      const view = draft.view;
      if (view.task !== "patterns") {
        delete view.items;
        delete view.groupBy;
      } else {
        view.x = view.items?.[0] || views[panel].x;
      }
      if (view.task !== "model") {
        delete view.outcome;
        delete view.predictors;
      }
      if (["one", "patterns", "model"].includes(view.task)) delete view.y;
      draft.base = views[panel];
    }
  }
  const drafts = pending.size;
  storeSelectionDrafts(dataset, pending);
  restoreSelectionDrafts(dataset, views, pending);
  return pending.size < drafts;
}
