import { approvedLabelLookup, labelKey, supportingQuote } from "./coding.js";
import { labelsForCategory } from "./interview-question-links.js";

const leafOf = (entry) => entry.sourceLabel || entry.label;
export const fullCodePath = (entry) =>
  [entry.category, leafOf(entry)].filter(Boolean).join(" › ");

export function guideForQuestionCategory(guide, link) {
  if (guide.mode !== "deductive" || !link) return guide;
  return {
    ...guide,
    confirmedCategory: link.category,
    vocabulary: link.valid
      ? labelsForCategory(guide.vocabulary, link.category)
      : [],
  };
}

function indexCategory(guide) {
  const vocabulary = guide.vocabulary || [];
  const known = approvedLabelLookup(vocabulary);
  const byLeaf = new Map();
  for (const entry of vocabulary) {
    const key = labelKey(leafOf(entry));
    if (!byLeaf.has(key)) byLeaf.set(key, []);
    byLeaf.get(key).push(entry);
  }
  return { known, byLeaf, confirmedCategory: guide.confirmedCategory };
}

// Model output can identify a sublabel without establishing its branch. Such
// a row is never passed to the assignment writer until the student chooses.
export function splitCategorySuggestions(rows, passages, guide) {
  if (guide.mode !== "deductive") return { assignments: rows, unresolved: [] };
  const byId = new Map((passages || []).map((p) => [p.id, p]));
  return splitIndexedSuggestions(rows, byId, indexCategory(guide));
}

function splitIndexedSuggestions(
  rows,
  byId,
  { known, byLeaf, confirmedCategory },
) {
  const assignments = [],
    unresolved = [],
    seen = new Set();
  for (const row of rows) {
    const spelling = typeof row?.code === "string" ? labelKey(row.code) : "";
    if (!spelling) {
      assignments.push(row);
      continue;
    }
    const named = known.get(spelling);
    const siblings = byLeaf.get(named ? labelKey(leafOf(named)) : spelling);
    if (!siblings || (siblings.length === 1 && !row.needsCategory)) {
      if (!named && siblings?.length === 1 && confirmedCategory)
        assignments.push({ ...row, code: siblings[0].label });
      else assignments.push(row);
      continue;
    }
    const p = byId.get(row.id);
    if (
      named &&
      (p?.codes?.includes(named.label) ||
        p?.declinedCodes?.includes(named.label))
    )
      continue;
    const quote = p && supportingQuote(p.text, row.quote);
    if (!quote) continue;
    const leaf = leafOf(siblings[0]);
    const key = JSON.stringify([p.id, labelKey(leaf), quote]);
    if (seen.has(key)) continue;
    seen.add(key);
    unresolved.push({ id: p.id, code: leaf, quote, needsCategory: true });
  }
  return { assignments, unresolved };
}

export function categoryOptions(guide, leaf) {
  return guide.vocabulary.filter(
    (entry) => labelKey(leafOf(entry)) === labelKey(leaf),
  );
}

export function reviewCategoryKey(row) {
  return JSON.stringify([row.id, labelKey(row.code), row.quote]);
}

// Revalidate a saved review against the current approved book. Existing drafts
// may contain a model's qualified guess from before category review existed.
export function prepareCategoryReview(draft, guide, passages) {
  if (guide.mode !== "deductive")
    return { ordinary: draft.matches, decisions: [], omitted: 0 };
  const byId = new Map((passages || []).map((p) => [p.id, p]));
  const ordinary = [],
    decisions = [],
    seen = new Set();
  const scopedIndexes = new Map();
  const accepted = new Set(draft.accepted || []);
  let omitted = 0;
  for (const row of [...draft.matches, ...(draft.unresolved || [])]) {
    const passage = byId.get(row?.id);
    if (!passage) {
      omitted++;
      continue;
    }
    const link = draft.categoryLinks?.[row.id];
    const scopeKey = link ? JSON.stringify([link.category, link.valid]) : "";
    if (!scopedIndexes.has(scopeKey))
      scopedIndexes.set(
        scopeKey,
        indexCategory(guideForQuestionCategory(guide, link)),
      );
    const scope = scopedIndexes.get(scopeKey);
    const { assignments, unresolved } = splitIndexedSuggestions(
      [row],
      byId,
      scope,
    );
    if (assignments.length) {
      const entry = scope.known.get(labelKey(assignments[0]?.code || ""));
      if (entry && !row.needsCategory)
        ordinary.push({ ...row, code: entry.label });
      else omitted++;
      continue;
    }
    const item = unresolved[0];
    if (!item) {
      omitted++;
      continue;
    }
    const key = reviewCategoryKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    const options = scope.byLeaf
      .get(labelKey(item.code))
      .filter(
        (entry) =>
          !passage.codes.includes(entry.label) &&
          !(passage.declinedCodes || []).includes(entry.label),
      );
    if (!options.length) continue;
    const old = accepted.has(JSON.stringify([row.id, row.code]))
      ? row.code
      : "";
    const saved = draft.categoryChoices?.[key] ?? old;
    const choice = options.find((e) => e.label === saved)?.label || "";
    decisions.push({ ...item, key, options, choice });
  }
  return { ordinary, decisions, omitted };
}
