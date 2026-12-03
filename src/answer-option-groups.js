import { hasDefinedOptions, numericAnswer, optionLevels } from "./survey-answers.js";

const distributionCharts = new Set([
  "bars",
  "dots",
  "gap",
  "stack",
  "grid",
  "table",
  "small",
  "profile",
]);

export function sharesAnswerAxis(v) {
  return (
    v.task === "patterns" &&
    v.patternMode === "separate" &&
    (v.chart === "profile" ||
      (!v.groupBy && ["grid", "stack"].includes(v.chart)))
  );
}

export function splitQuestion(v) {
  if (v.task === "patterns") return v.groupBy;
  if (["two", "group"].includes(v.task)) return v.y;
}

// Numerical summaries need each observation's original value. Use this same
// distinction in the chooser, the active figure and the bot's description.
export function hasCombinedAnswers(d, v) {
  if (d?.kind !== "table" || !v.answerGroups) return false;
  let ids = [v.x, splitQuestion(v)];
  if (v.task === "model") ids = [v.outcome, ...(v.predictors || [])];
  else if (v.task === "patterns") ids = [...(v.items || []), v.groupBy];
  else if (["line", "scatter"].includes(v.chart)) ids.push(v.z);
  return ids.some((id) => {
    if (!id || !v.answerGroups[id]?.length) return false;
    return storedGroups(v, d.fields.find((field) => field.id === id)).length > 0;
  });
}

export function usesOriginalAnswers(d, v, chart = v.chart) {
  if (d?.kind !== "table" || !v.answerGroups || distributionCharts.has(chart)) return false;
  // Box plots and cumulative curves can still combine the groups they compare.
  if (chart === "box" || chart === "cumulative")
    return !!storedGroups(v, d.fields.find((field) => field.id === v.x)).length;
  return hasCombinedAnswers(d, v);
}

export function answerGroupingFields(d, v) {
  if (d?.kind !== "table") return [];
  const splitOnly = ["box", "cumulative"].includes(v?.chart);
  if (!distributionCharts.has(v?.chart) && !splitOnly) return [];
  const ids = [splitQuestion(v)];
  if (!splitOnly && v.task === "patterns") ids.unshift(...(v.items || []));
  if (!splitOnly && ["one", "two", "group"].includes(v.task)) ids.unshift(v.x);
  return [...new Set(ids)]
    .map((id) => d.fields.find((f) => f.id === id))
    .filter((f) => {
      if (!f || f.roles?.includes("open")) return false;
      if (!["category", "ordered", "number"].includes(f.type)) return false;
      const levels = optionLevels(f);
      return levels.length >= 3 && (
        f.type !== "number" ||
        hasDefinedOptions(f) ||
        levels.every((value) => Number.isFinite(numericAnswer(value)))
      );
    });
}

// Persist original answer strings and field IDs. Their order is defined by the
// questionnaire, never by the order in which the student ticks the checkboxes.
export function validatedAnswerGroups(field, groups) {
  if (!Array.isArray(groups))
    throw Error("Choose the answer options to combine.");
  if (!groups.length) return [];
  const levels = optionLevels(field).map(String);
  const indices = new Map(levels.map((value, i) => [value, i]));
  const used = new Set();
  const names = new Set();
  const checked = groups.map((group) => {
    const label = typeof group?.label === "string" ? group.label.trim() : "";
    if (!label || names.has(label))
      throw Error("Give each combined category a different name.");
    names.add(label);
    if (!Array.isArray(group.options) || group.options.length < 2)
      throw Error(
        "Select at least two original answer options for each combination.",
      );
    for (const value of group.options) {
      if (!indices.has(value))
        throw Error(
          "An answer option has changed. Check the original options and try again.",
        );
      if (used.has(value))
        throw Error(
          "Each original answer option can belong to only one combination.",
        );
      used.add(value);
    }
    return {
      label,
      options: [...group.options].sort(
        (a, b) => indices.get(a) - indices.get(b),
      ),
    };
  });
  if (
    checked.some(
      ({ label, options }) => indices.has(label) && !options.includes(label),
    )
  )
    throw Error(
      "Choose a name distinct from the original answers outside that combination.",
    );
  if (levels.length - used.size + checked.length < 2)
    throw Error("Keep at least two answer categories in the figure.");
  return checked.sort(
    (a, b) => indices.get(a.options[0]) - indices.get(b.options[0]),
  );
}

export function storedGroups(v, field) {
  if (!field) return [];
  const groups = v.answerGroups?.[field.id];
  if (!Array.isArray(groups) || !groups.length) return [];
  // An old figure may point to options since renamed or reclassified. Never
  // silently apply just the remaining half of a saved combination.
  try {
    return validatedAnswerGroups(field, groups);
  } catch {
    return [];
  }
}

export function activeAnswerGroups(d, v, fieldId) {
  if (!v?.answerGroups?.[fieldId]) return [];
  const field = answerGroupingFields(d, v).find((f) => f.id === fieldId);
  return field ? storedGroups(v, field) : [];
}

export function originalAnswerOptions(d, v, fieldId, displayLabel) {
  return (
    activeAnswerGroups(d, v, fieldId).find(
      (group) => group.label === displayLabel,
    )?.options || [displayLabel]
  );
}

export function displayAnswerOptions(d, v, field) {
  const groups = activeAnswerGroups(d, v, field.id);
  const options = optionLevels(field).map(String);
  return groups.length ? groupedLevels(options, lookupFor(groups)) : options;
}

export function lookupFor(groups) {
  return new Map(
    groups.flatMap(({ label, options }) =>
      options.map((value) => [value, label]),
    ),
  );
}

export function groupedLevels(levels, lookup) {
  return lookup
    ? [
        ...new Set(
          Array.from(
            levels,
            (label) => lookup.get(String(label)) ?? String(label),
          ),
        ),
      ]
    : levels;
}

// Build lookups once per figure, including when a grouped comparison needs
// to tally the same choices separately within each group of respondents.
export function answerGroupingPlan(d, v) {
  const lookups = new Map(),
    descriptions = [];
  if (v.answerGroups) {
    for (const field of answerGroupingFields(d, v)) {
      const groups = storedGroups(v, field);
      if (!groups.length) continue;
      lookups.set(field.id, lookupFor(groups));
      descriptions.push({
        fieldId: field.id, question: field.label, groups,
        ...(field.id === splitQuestion(v) && { split: true }),
      });
    }
  }
  return { lookups, descriptions };
}

// One legend may compare several outcomes only when a colour or position
// represents the same original responses for each of those outcomes.
export function matchingAnswerGroups(fields, levels, plan) {
  if (!fields.some((field) => plan.lookups.has(field.id))) return true;
  const first = plan.lookups.get(fields[0].id);
  return (
    Boolean(first) &&
    fields.every((field) => {
      const lookup = plan.lookups.get(field.id);
      return (
        lookup &&
        levels.every(
          (value) => lookup.get(String(value)) === first.get(String(value)),
        )
      );
    })
  );
}

export function formatAnswerGrouping(
  descriptions,
  selectedLabels,
  displayLabel = (label) => label,
  displayQuestion = (question) => question,
) {
  const quote = (s) => "“" + s + "”";
  const questionsByNote = new Map();
  for (const description of descriptions) {
    const { question, groups } = description;
    const note = groups
      .map(
        ({ label, options }) =>
          quote(displayLabel(label, description)) +
          " includes " +
          options.map(quote).join(" and "),
      )
      .join(". ");
    if (!questionsByNote.has(note)) questionsByNote.set(note, []);
    questionsByNote.get(note).push(displayQuestion(question, description));
  }
  const hasSplit = descriptions.some((entry) => entry.split);
  return Array.from(questionsByNote, ([note, questions]) => {
    if (!hasSplit && (!selectedLabels || questions.length === selectedLabels.length))
      return note + ".";
    return "For " + questions.map(quote).join(" and ") + ", " + note + ".";
  }).join(" ");
}

export function describeAnswerGrouping(summary, plan) {
  if (!plan.descriptions.length) return summary;
  summary.answerGroupings = plan.descriptions;
  summary.answerGroupingNote = formatAnswerGrouping(
    plan.descriptions,
    summary.selectedLabels,
  );
  const merged = new Map(
    plan.descriptions.map(({ fieldId, groups }) => [
      fieldId,
      new Map(groups.map(({ label, options }) => [label, options])),
    ]),
  );
  const outcome = plan.descriptions.find((entry) => !entry.split);
  for (const cell of summary.records) {
    if (cell.keyParts) continue;
    const options = merged
      .get(cell.fieldId ?? outcome?.fieldId)
      ?.get(cell.label);
    if (options) cell.originalOptions = options;
  }
  return summary;
}
