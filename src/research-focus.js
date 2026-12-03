import { chartFields } from "./question-matching.js";
import { filteredRows } from "./import.js";
import { candidateGroupReader } from "./survey-grouping.js";
import { storedGroups } from "./answer-option-groups.js";
import {
  groupChoices,
  groupValue,
  patternChoices,
  selectionLimit,
} from "./patterns.js";

export const focusLimit = 2000;
export const readFocus = (value) =>
  typeof value === "string" ? value.trim().slice(0, focusLimit) : "";

// A focus declaration can precede a separate task in the same message.
export function projectFocusMessage(message) {
  if (
    !/^(?:(?:our|my|the) (?:project|study|research) is (?:about|on)|(?:our|my) research question is|(?:we|I) (?:want|aim) to find out)\b/i.test(
      message,
    )
  )
    return null;
  const next =
    /(?:[.!?;]\s+|\n+|,\s+(?:and\s+)?|\s+and\s+(?:then\s+)?)(?=(?:(?:can|could|would) you\s+)?(?:please\s+)?(?:draw|plot|create|make|show|compare|visuali[sz]e|code|apply|filter|fit|suggest|explain|summari[sz]e|calculate|list)\b)/i.exec(
      message,
    );
  if (!next) return { focus: message };
  const split = next.index + next[0].length;
  return {
    focus: message.slice(0, next.index).trim(),
    request: message.slice(split).trim(),
  };
}

export function researchCatalogue(d, view, focus, question, keepItems) {
  const text = d.kind === "text";
  const items =
    view.task === "patterns"
      ? view.items || []
      : view.task === "two"
        ? [view.x, view.y]
        : view.x
          ? [view.x]
          : [];
  const selected = keepItems ? items : [];
  const records = text
    ? d.sources.filter(
        (r) =>
          !view.filter ||
          (view.filter === "source" ? r : groupValue(d, view.filter, r)) ===
            view.value,
      )
    : filteredRows(d, view);
  const groupingFields = groupChoices(d, selected, view).filter(([key]) => {
    if (key === view.filter) return false;
    const readGroup = text
      ? (row) => groupValue(d, key, row)
      : candidateGroupReader(d.fields.find((field) => field.id === key), view);
    let first = "";
    for (const r of records) {
      const value = readGroup(r);
      if (value && first && value !== first) return true;
      if (value) first = value;
    }
    return false;
  });
  const choices = patternChoices(d, view);
  const definitions = new Map(
    [...(d.coding?.book || []), ...(d.coding?.meanings || [])].map((e) => [
      e.label,
      e.definition,
    ]),
  );
  return {
    projectFocus: focus,
    proposedExplanation: d.explanation || undefined,
    confirmedQuestionRoles: d.fields
      ?.filter(
        (f) =>
          Array.isArray(f.roles) && f.roles.length && f.type !== "metadata",
      )
      .map(({ id, roles }) => ({ id, roles })),
    datasetKind: d.openAnswers
      ? "written survey answers"
      : text
        ? "interviews"
        : "survey or table",
    questions: text ? undefined : chartFields(d.fields, focus + " " + question),
    themes: text
      ? choices.map(([label]) => ({
          label,
          meaning: definitions.get(label) || undefined,
        }))
      : undefined,
    selectableForPatterns: choices.map(([id]) => id),
    combinedQuestions: text ? undefined : d.fields
      .filter((field) => storedGroups(view, field).length)
      .map((field) => field.id),
    allowedModes: text
      ? ["sources", "passages", "interviews"]
      : ["separate", "together"],
    groupingFields,
    selectionToKeep: selected,
    groupRequested: keepItems,
    currentFilter: view.filter
      ? { field: view.filter, value: view.value }
      : undefined,
  };
}

// The model proposes measures. The browser checks their identities and chooses
// a supported chart before offering it to the student.
export function researchChart(pick, c) {
  const group = pick.groupBy || "";
  const text = ["interviews", "written survey answers"].includes(c.datasetKind);
  // A survey grouping column has its own role even when also listed as an item.
  const items =
    !text && group && Array.isArray(pick.items)
      ? pick.items.filter((id) => id !== group)
      : pick.items;
  if (
    !Array.isArray(items) ||
    !items.length ||
    items.length > selectionLimit ||
    new Set(items).size !== items.length ||
    typeof pick.explanation !== "string" ||
    !pick.explanation.trim()
  )
    return null;
  if (
    c.groupRequested &&
    (!group ||
      !c.selectionToKeep.length ||
      items.length !== c.selectionToKeep.length ||
      !c.selectionToKeep.every((id) => items.includes(id)))
  )
    return null;
  if (group && !c.groupingFields.some(([id]) => id === group)) return null;
  const fields = items.map((id) => c.questions?.find((f) => f.id === id));
  if (!text && !group && fields.every((f) => f?.type === "number")) {
    const combined = items.some((id) => c.combinedQuestions?.includes(id));
    if (items.length === 1)
      return { task: "one", x: items[0], y: "", chart: combined ? "bars" : "hist" };
    if (items.length === 2 && !combined)
      return { task: "two", x: items[0], y: items[1], chart: "scatter" };
  }
  if (!items.every((id) => c.selectableForPatterns.includes(id))) return null;
  const mode =
    text && pick.patternMode === "separate"
      ? "sources"
      : pick.patternMode || (text ? "sources" : "separate");
  if (
    !(
      text ? ["sources", "interviews", "passages"] : ["separate", "together"]
    ).includes(mode)
  )
    return null;
  return {
    task: "patterns",
    items,
    groupBy: group,
    patternMode: mode,
    themeUnit: "interviews",
    chart:
      (!text && group && mode === "separate") ||
      (text && !group && mode === "sources")
        ? "grid"
        : "bars",
    ...(!text && group && mode === "separate" ? { percentBase: "group" } : {}),
  };
}

export function researchExplanation(sentence, catalogue) {
  const names = new Map((catalogue.questions || []).map((f) => [f.id, f.name]));
  return sentence.replace(
    / ?\((c\d+)\)|\b(c\d+)\b/gi,
    (match, parenthetical, standalone) => {
      const label = names.get((parenthetical || standalone).toLowerCase());
      if (!label) return match;
      return parenthetical ? "" : label;
    },
  );
}
