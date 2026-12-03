import { hasDefinedOptions, optionLevels } from "./survey-answers.js";
import {
  answerGroupingPlan,
  groupedLevels,
  lookupFor,
  splitQuestion,
  storedGroups,
} from "./answer-option-groups.js";
import { bisectRight, extent, ticks } from "d3";

// Use the full field's range so a filter never changes which band a score belongs to.
// Survey fields receive a new levels array when their data or labels change.
const byLevels = new WeakMap();

export function numberBands(field) {
  if (field?.type !== "number" || field.levels.length <= 30) return null;
  if (byLevels.has(field.levels)) return byLevels.get(field.levels);
  const values = field.levels.map(Number);
  if (!values.every(Number.isFinite)) return null;
  const [low, high] = extent(values);
  const cuts = ticks(low, high, 6).filter((n) => n > low && n < high);
  const bounds = [low, ...cuts, high];
  const integral =
    values.every(Number.isInteger) && cuts.every(Number.isInteger);
  const labels = bounds.slice(1).map((end, index) => {
    const start = bounds[index];
    const last = index === cuts.length;
    if (integral) {
      const stop = last ? end : end - 1;
      return start === stop ? String(start) : start + "–" + stop;
    }
    return start + (last ? " to " : " to <") + end;
  });
  const bands = {
    labels,
    forValue: (value) => labels[bisectRight(cuts, Number(value))],
  };
  byLevels.set(field.levels, bands);
  return bands;
}

export function surveyGroupReader(field, lookup, bandNumbers = true) {
  // A student's categories take precedence over automatically generated bands.
  if (lookup || !bandNumbers)
    return (row) => {
      const raw = String(row[field.id] ?? "");
      return lookup?.get(raw) ?? raw;
    };
  const bands = numberBands(field);
  return (row) => {
    const raw = String(row[field.id] ?? "").trim();
    if (field.type !== "number" || !raw) return raw;
    if (!Number.isFinite(Number(raw))) return "";
    return bands ? bands.forValue(raw) : raw;
  };
}

// Use the same mapping for a plotted cell, its source rows and the bot's counts.
export function surveySplitReader(
  table,
  view,
  plan = answerGroupingPlan(table, view),
) {
  const id = splitQuestion(view);
  const field = table.fields.find((f) => f.id === id);
  if (!field) return () => "";
  return surveyGroupReader(
    field,
    plan.lookups.get(id),
    view.task === "patterns" || ["box", "cumulative"].includes(view.chart),
  );
}

// Before choosing a split, assess the groups that the proposed chart would show.
export function candidateGroupReader(field, view) {
  const groups = storedGroups(view, field);
  return surveyGroupReader(
    field,
    groups.length ? lookupFor(groups) : undefined,
  );
}

export function orderedGroups(field, observed, lookup) {
  const bands = lookup ? null : numberBands(field);
  const levels = bands?.labels ?? comparisonLevels(field, observed, lookup);
  return observed ? levels.filter((key) => observed.has(key)) : levels;
}

// Numerical summaries share the same split and keep empty, defined groups.
export function numericGroupOrder(keys, table, view, field, plan) {
  const id = splitQuestion(view);
  if (!id) return [...keys];
  const lookup = plan.lookups.get(id);
  const observed = new Set(keys);
  return hasDefinedOptions(field)
    ? comparisonGroups(field, observed, table, view, true, lookup)
    : orderedGroups(field, observed, lookup);
}

function comparisonLevels(field, observed, lookup) {
  if (!lookup) return optionLevels(field, observed || []);
  // Keep the position of the first original answer even for a numerical name.
  const levels = groupedLevels(optionLevels(field), lookup);
  return [...new Set([...levels, ...(observed || [])])];
}

// Categorical group axes use all known options, including empty groups. A
// deliberate filter on that same question still selects just the requested group.
export function comparisonGroups(
  field,
  observed,
  table,
  view,
  bandNumbers = false,
  lookup,
) {
  if (
    field.type === "number" &&
    bandNumbers &&
    (numberBands(field) || !field.answerLabels?.length)
  )
    return orderedGroups(field, observed, lookup);
  if (
    !["category", "ordered"].includes(field.type) &&
    !field.answerLabels?.length
  )
    return comparisonLevels(field, observed, lookup).filter((key) =>
      observed.has(key),
    );
  const known = optionLevels(field, observed);
  const excluded = new Set(
    (table?.rules || [])
      .filter((rule) => rule.field === field.id)
      .map((rule) => rule.value),
  );
  const eligible = known.filter(
    (key) =>
      !excluded.has(key) && (view.filter !== field.id || key === view.value),
  );
  return groupedLevels(eligible, lookup);
}
