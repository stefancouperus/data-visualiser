import { isUnrankedAnswer, recognisedOrdinalScale } from "./survey-ordinal.js";
import { hasDefinedOptions, optionLevels } from "./survey-answers.js";
import {
  answerGroupingPlan,
  groupedLevels,
  matchingAnswerGroups,
} from "./answer-option-groups.js";

// A questionnaire supplies all offered options, while a CSV can contain only
// the answers people gave. A recognisable agreement vocabulary can align
// partially observed scales without supplying a zero for an unknown option.
export function sharedSurveyScale(d, v, plan) {
  if (
    d?.kind !== "table" ||
    v.task !== "patterns" ||
    v.patternMode !== "separate" ||
    (v.groupBy && v.percentBase === "answer") ||
    !Array.isArray(v.items) ||
    v.items.length < 2 ||
    v.items.length > 6 ||
    new Set(v.items).size !== v.items.length ||
    v.items.includes(v.groupBy)
  )
    return null;
  const fields = v.items.map((id) => d.fields.find((f) => f.id === id));
  if (
    fields.some(
      (f) =>
        !f ||
        f.roles?.includes("open") ||
        !["ordered", "category", "number"].includes(f.type),
    )
  )
    return null;
  if (new Set(fields.map((f) => f.label)).size !== fields.length) return null;
  const options = fields.map((f) => optionLevels(f));
  const union = [...new Set(options.flat())];
  plan ??= answerGroupingPlan(d, { ...v, chart: "profile" });
  const first = plan.lookups.get(fields[0].id);
  if (
    union.length < 2 ||
    (union.length > 12 &&
      (!first || groupedLevels(union, first).length > 12)) ||
    options.some((levels) => !levels.length)
  )
    return null;
  const sameSet = options.every((choices) => choices.length === union.length);
  const recognised = recognisedOrdinalScale(union);
  // Known instrument definitions with different answer sets represent different
  // scales, even if they happen to use similar words.
  if (
    !sameSet &&
    (!recognised ||
      fields.some(
        (f, i) => hasDefinedOptions(f) && options[i].length !== union.length,
      ))
  )
    return null;
  const numeric = fields.every((f) => f.type === "number");
  if (fields.some((f) => f.type === "number") && !numeric) return null;
  const explicit = fields.flatMap((f, i) =>
    f.type === "ordered" ||
    ((numeric || recognised) &&
      (f.optionOrderConfirmed || f.answerLabels?.length))
      ? [options[i]]
      : [],
  );
  const orderedLevels =
    explicit.find((scale) => scale.length === union.length) ||
    (numeric ? [...union].sort((a, b) => Number(a) - Number(b)) : recognised);
  // A nominal instrument can specify a display order without implying that
  // the distances between options, or a connecting line, have a meaning.
  const sourceOrder = fields.findIndex(
    (f, i) => options[i].length === union.length && hasDefinedOptions(f),
  );
  if (
    numeric &&
    (union.some((label) => !Number.isFinite(Number(label))) ||
      new Set(union.map(Number)).size !== union.length)
  )
    return null;
  if (
    orderedLevels &&
    explicit.some((choices) =>
      choices.some(
        (item, index) =>
          index > 0 &&
          orderedLevels.indexOf(item) <
            orderedLevels.indexOf(choices[index - 1]),
      ),
    )
  )
    return null;
  // These explicit answer choices belong in valid totals, but have no position
  // on a scale of agreement, frequency or intensity.
  const unranked = union.some(isUnrankedAnswer);
  // The horizontal positions represent response categories. Join numerical
  // categories only when that spacing also represents their numerical scale.
  const evenlySpaced =
    !numeric ||
    orderedLevels.slice(2).every((level, i) => {
      const step = Number(orderedLevels[1]) - Number(orderedLevels[0]);
      return (
        Math.abs(Number(level) - Number(orderedLevels[i + 1]) - step) <=
        1e-10 * Math.max(1, Math.abs(step))
      );
    });
  const levels = orderedLevels || options[sourceOrder] || union;
  const ordered = Boolean(orderedLevels) && !unranked && evenlySpaced;
  if (!fields.some((field) => plan.lookups.has(field.id))) return { levels, ordered };
  const originalLevels = levels.map(String);
  if (!matchingAnswerGroups(fields, originalLevels, plan)) return null;
  const displayed = groupedLevels(originalLevels, first);
  // If a category combines non-adjacent ranks, a line would imply an order
  // the new categories no longer possess. They can still be compared as dots.
  const positions = originalLevels.map((level) =>
    displayed.indexOf(first.get(level) ?? level),
  );
  return {
    levels: displayed,
    ordered:
      ordered &&
      positions.every((position, i) => !i || position >= positions[i - 1]),
  };
}

export function asSurveyProfile(summary, v, scale) {
  const groupSeries = !!v.groupBy && v.profileSeries === "groups";
  if (!v.groupBy) {
    for (const cell of summary.records) {
      cell.question = cell.group;
      cell.groupValue = "";
    }
  }
  summary.title =
    v.title ||
    "Answer distributions" +
      (summary.groupLabel ? " by " + summary.groupLabel : "");
  summary.surveyProfile = { ...scale, groupSeries };
  summary.x = "Answer options";
  summary.y = "Percentage answering (%)";
  summary.unit =
    "% of valid answers to each question" +
    (v.groupBy ? " within each group" : "");
  // groupedSummary uses the records with a known group for its total. Keep its
  // explicit exclusion note, which also accounts for numeric grouping bands.
  const offered = new Map();
  for (const r of summary.records) {
    if (!offered.has(r.fieldId)) offered.set(r.fieldId, new Set());
    offered.get(r.fieldId).add(r.label);
  }
  const partial = [...offered.values()].some(
    (levels) => levels.size < scale.levels.length,
  );
  const scopeNote = v.groupBy
    ? summary.note
    : summary.n +
      " selected records. Blank answers are omitted separately for each question.";
  summary.note =
    scopeNote +
    (partial
      ? " A gap means that answer option was never recorded for this question and its availability could not be confirmed."
      : "") +
    " Similar percentages describe answer distributions; the same people may have answered the questions differently.";
  if (summary.records.some((r) => !scale.levels.includes(r.label)))
    throw Error(
      "The recorded answers include values outside the selected scale. Check the question settings.",
    );
  return summary;
}
