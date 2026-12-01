import { filteredRows } from "./import.js";

// Qualtrics question definitions contain simple HTML as well as plain text.
function wording(value) {
  const content = String(value ?? "")
    .replace(/<br\s*\/?\s*>|<\/p>/gi, " ")
    .replace(/<[^>]*>/g, "");
  return content
    .replace(
      /&(#(?:x[\da-f]+|\d+)|amp|quot|apos|nbsp|lt|gt);/gi,
      (original, key) => {
        if (!key.startsWith("#"))
          return {
            amp: "&",
            quot: '"',
            apos: "'",
            nbsp: " ",
            lt: "<",
            gt: ">",
          }[key.toLowerCase()];
        const n =
          key[1]?.toLowerCase() === "x"
            ? parseInt(key.slice(2), 16)
            : Number(key.slice(1));
        return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : original;
      },
    )
    .replace(/\s+/g, " ")
    .trim();
}

export function applyAnswerLabels(table, field, entries) {
  if (field.roles?.includes("open")) return false;
  const lookup = new Map(entries);
  const values = new Set(
    table.rows.map((row) => row[field.id]).filter(Boolean),
  );

  const labels = new Set(lookup.values());
  const coded = [...values].every((value) => lookup.has(value));
  const alreadyLabelled = [...values].every((value) => labels.has(value));
  // Some numerical questionnaires use the same strings for different export
  // codes and displayed scores. A response file alone cannot resolve those.
  if (
    coded &&
    alreadyLabelled &&
    [...values].some((value) => lookup.get(value) !== value)
  )
    return false;
  if (coded) {
    for (const rule of table.rules || []) {
      if (rule.field === field.id && lookup.has(rule.value))
        rule.value = lookup.get(rule.value);
    }
    for (const row of table.rows) {
      if (lookup.has(row[field.id])) row[field.id] = lookup.get(row[field.id]);
    }
  } else if (!alreadyLabelled) return false;
  const manual = field.type === "ordered" || field.optionOrderConfirmed;
  const previous = manual
    ? field.levels.map((value) =>
        coded ? (lookup.get(value) ?? value) : value,
      )
    : [];
  field.levels = [...new Set([...previous, ...labels])];
  field.answerLabels = entries;
  if (field.type !== "ordered")
    field.type = [...labels].every((label) =>
      /^[-+]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(label),
    )
      ? "number"
      : "category";
  return true;
}

export function labelledSurvey(table, definition) {
  if (!Array.isArray(definition?.SurveyElements))
    throw Error(
      "Choose the questionnaire exported from Qualtrics as a QSF file.",
    );
  const questions = new Map();
  for (const element of definition.SurveyElements) {
    const q = element.Payload;
    if (element.Element !== "SQ" || !q?.QuestionID) continue;
    for (const key of new Set(
      [q.DataExportTag, q.QuestionID].filter(Boolean),
    )) {
      questions.set(key, questions.has(key) ? null : q);
    }
  }
  const copy = structuredClone(table);
  let matched = 0,
    decoded = 0;
  const samples = [];
  for (const field of copy.fields) {
    if (field.type === "metadata") continue;
    const matrix = field.raw.match(/^(.+)_([^_]+)$/);
    const exact = questions.get(field.raw);
    const q = exact || (matrix && questions.get(matrix[1]));
    if (!q) continue;
    const stem = wording(q.QuestionText);
    const item = !exact && wording(q.Choices?.[matrix[2]]?.Display);
    if (!stem || (!exact && !item)) continue;
    const label = item ? stem + " — " + item : stem;
    // A named question in the export must agree with this questionnaire.
    if (
      field.label !== field.raw &&
      !wording(field.label).toLowerCase().startsWith(stem.toLowerCase())
    )
      continue;
    field.label = label;
    matched++;
    const single =
      exact && q.QuestionType === "MC" && /^(SA|DL$)/.test(q.Selector || "");
    const matrixScale =
      !exact &&
      q.QuestionType === "Matrix" &&
      q.Selector === "Likert" &&
      q.SubSelector === "SingleAnswer";
    const choices = single ? q.Choices : matrixScale ? q.Answers : null;
    if (choices) {
      const order =
        (single ? q.ChoiceOrder : q.AnswerOrder) || Object.keys(choices);
      const entries = order.map((id) => [
        String(q.RecodeValues?.[id] ?? id),
        wording(choices[id]?.Display),
      ]);
      if (
        entries.length &&
        entries.every(([, text]) => text) &&
        new Set(entries.map(([k]) => k)).size === entries.length &&
        new Set(entries.map(([, text]) => text)).size === entries.length &&
        applyAnswerLabels(copy, field, entries)
      ) {
        decoded++;
      }
    }
    if (field.levels.length && samples.length < 4)
      samples.push([field.label, field.levels.slice(0, 3).join(" · ")]);
  }
  if (!matched)
    throw Error(
      "No question matched this export. Choose the QSF for the same questionnaire, or export the responses with choice text.",
    );
  if (table.rules?.length) {
    const before = new Set(filteredRows(table));
    const after = new Set(filteredRows(copy));
    if (
      table.rows.some((row, i) => before.has(row) !== after.has(copy.rows[i]))
    )
      throw Error(
        "Applying these labels would change which responses are excluded. Review the exclusion rules before adding this questionnaire.",
      );
  }
  return { copy, matched, decoded, samples };
}
