import { structuredAnswer } from "./bot-response.js";
import {
  labelKey,
  normaliseCodingReference,
  supportingQuote,
} from "./coding.js";
import { categoryOptions } from "./interview-category-review.js";

const sentenceReader =
  typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "sentence" })
    : null;

// Keep the original wording, including punctuation and diacritics. The full
// answer remains available when many short sentences exceed the option limit.
function numberedExtracts(text, passageNumber) {
  const sentences = sentenceReader
    ? Array.from(sentenceReader.segment(text), (s) => s.segment)
    : [text];
  const pieces = [],
    maxLength = 220,
    maxOptions = 24;
  for (const sentence of sentences) {
    let rest = sentence.trim();
    while (rest.length > maxLength) {
      const space = rest.lastIndexOf(" ", maxLength);
      let cut = space >= maxLength / 2 ? space : maxLength;
      if (/[\uDC00-\uDFFF]/u.test(rest[cut])) cut--;
      pieces.push(rest.slice(0, cut));
      rest = rest.slice(cut).trimStart();
    }
    if (rest) pieces.push(rest);
  }
  const count = Math.min(pieces.length, maxOptions);
  return Array.from({ length: count }, (_, i) => {
    const index =
      pieces.length <= maxOptions
        ? i
        : Math.round((i * (pieces.length - 1)) / (maxOptions - 1));
    return { id: `P${passageNumber}E${i + 1}`, text: pieces[index] };
  });
}

// Short answers to a confirmed question often express their entire meaning in
// one sentence. Give that evidence a selectable ID before the first request.
export function linkedAnswerExtracts(context) {
  if (!context.guide.confirmedCategory) return context;
  return {
    ...context,
    passages: context.passages.map((p, i) => {
      if (p.text.length > 400) return p;
      const extracts = numberedExtracts(p.text, i + 1);
      return extracts.length && extracts.length <= 6 ? { ...p, extracts } : p;
    }),
  };
}

export function readExtractCitations(rows, passages) {
  const byId = new Map(passages.map((p) => [p.id, p]));
  return rows.flatMap((row) => {
    if (row?.extractId === undefined) return [row];
    const passage = byId.get(row.id);
    const extract = passage?.extracts?.find((e) => e.id === row.extractId);
    if (!extract) return [];
    // If both forms are supplied, the quoted words must belong to this
    // extract too. A question quotation cannot be rescued by a plausible ID.
    const quote = row.quote
      ? supportingQuote(extract.text, row.quote)
      : extract.text;
    return quote ? [{ ...row, quote }] : [];
  });
}

// Ask once for exact evidence for an existing proposal. Rechecking never
// authorises a new code or a different passage, and cannot displace valid work.
export async function recoverQuotations(
  context,
  suggestions,
  allowed,
  requestTutor,
) {
  const passages = new Map(context.passages.map((p) => [p.id, p]));
  const pair = (id, code) => JSON.stringify([id, code]);
  const unresolved = new Map(),
    supported = new Set();
  function candidate(row) {
    const p = passages.get(row?.id);
    if (!p || typeof row?.code !== "string") return null;
    const entry = allowed.get(labelKey(row.code));
    if (entry)
      return {
        p,
        code: entry.label,
        leaf: entry.sourceLabel || entry.label,
        key: pair(p.id, entry.label),
      };
    // A supported shared sublabel can be checked for its words without
    // inventing a branch. The downstream category chooser stays unresolved.
    const matching = categoryOptions(context.guide, row.code);
    if (!matching.length) return null;
    const leaf = matching[0].sourceLabel || matching[0].label;
    const ambiguous = matching.length > 1;
    if (!ambiguous && !context.guide.confirmedCategory) return null;
    const code = ambiguous ? leaf : matching[0].label;
    return { p, code, leaf, ambiguous, key: pair(p.id, code) };
  }
  for (const row of suggestions) {
    const c = candidate(row);
    if (!c) continue;
    if (supportingQuote(c.p.text, row.quote)) {
      supported.add(c.key);
      unresolved.delete(c.key);
      continue;
    }
    if (supported.has(c.key) || unresolved.size >= 12) continue;
    // Words copied from the question or another answer are a misattribution.
    // Only recheck genuine quotation problems in the referenced answer.
    if (
      (c.p.precedingQuestion &&
        supportingQuote(c.p.precedingQuestion, row.quote)) ||
      context.passages.some(
        (other) =>
          other.id !== c.p.id && supportingQuote(other.text, row.quote),
      )
    )
      continue;
    unresolved.set(c.key, {
      ...c,
      needsCategory: c.ambiguous || row.needsCategory === true,
    });
  }
  if (!unresolved.size) return suggestions;
  const relevant = [...unresolved.values()];
  const ids = new Set(relevant.map((c) => c.p.id));
  const leaf = (entry) => labelKey(entry.sourceLabel || entry.label);
  const meanings = new Set(relevant.map((c) => labelKey(c.leaf)));
  const vocabulary = context.guide.vocabulary.filter((entry) =>
    meanings.has(leaf(entry)),
  );
  const extractsByPassage = new Map();
  const answers = context.passages
    .filter((p) => ids.has(p.id))
    .map((p, i) => {
      const extracts = numberedExtracts(p.text, i + 1);
      extractsByPassage.set(p.id, new Map(extracts.map((e) => [e.id, e.text])));
      return {
        id: p.id,
        text: p.text,
        codes: p.codes,
        extracts,
        ...(p.precedingQuestion
          ? { precedingQuestion: p.precedingQuestion }
          : {}),
        ...(p.declinedCodes?.length ? { declinedCodes: p.declinedCodes } : {}),
      };
    });
  let corrected;
  try {
    const answer = await requestTutor({
      skill: "coding",
      question:
        'Check only the supplied proposed (passage ID, code) pairs. Their earlier quotations could not be found in the answer. Decide independently whether the participant’s words support the proposed meaning. If so, return the best matching extractId from that answer, passage id, code exactly as given in proposedPairs, and a reason. The app will retrieve its original words. If a pair has needsCategory:true, check only the shared sublabel and leave the category for the student. An optional guide.confirmedCategory establishes the topic, even for brief answers; only the answer establishes the sublabel. The preceding question is context only. Return {"suggestions":[]} if there is no supporting extract.',
      context: {
        guide: { ...context.guide, vocabulary },
        passages: answers,
        proposedPairs: relevant.map(({ p, code, ambiguous }) => ({
          id: p.id,
          code,
          ...(ambiguous && { needsCategory: true }),
        })),
      },
    });
    corrected = structuredAnswer(answer)?.suggestions;
  } catch (err) {
    if (err?.name === "AbortError") throw err;
  }
  if (!Array.isArray(corrected)) return suggestions;
  const fixed = new Set(),
    repairs = [];
  for (const suggestion of corrected) {
    const row = normaliseCodingReference(suggestion);
    const c = candidate(row);
    if (!c || !unresolved.has(c.key) || fixed.has(c.key)) continue;
    const extract = extractsByPassage.get(c.p.id)?.get(row.extractId);
    const quote =
      row.extractId === undefined
        ? supportingQuote(c.p.text, row.quote)
        : extract &&
          (row.quote ? supportingQuote(extract, row.quote) : extract);
    if (!quote) continue;
    fixed.add(c.key);
    repairs.push({
      ...row,
      code: c.code,
      quote,
      ...(unresolved.get(c.key).needsCategory && { needsCategory: true }),
    });
  }
  return [
    ...suggestions.filter((row) => {
      const c = candidate(row);
      return !c || !fixed.has(c.key) || supportingQuote(c.p.text, row.quote);
    }),
    ...repairs,
  ];
}
