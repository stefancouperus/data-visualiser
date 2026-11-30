import { structuredAnswer } from "./bot-response.js";
import { labelKey, supportingQuote } from "./coding.js";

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
    const entry =
      typeof row?.code === "string" && allowed.get(labelKey(row.code));
    return p && entry ? { p, entry, key: pair(p.id, entry.label) } : null;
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
    // A proposal grounded solely in the interviewer is a misattribution,
    // not a copying error that warrants another invitation to find support.
    if (
      c.p.precedingQuestion &&
      supportingQuote(c.p.precedingQuestion, row.quote)
    )
      continue;
    unresolved.set(c.key, c);
  }
  if (!unresolved.size) return suggestions;
  const relevant = [...unresolved.values()];
  const ids = new Set(relevant.map((c) => c.p.id));
  const leaf = (entry) => labelKey(entry.sourceLabel || entry.label);
  const meanings = new Set(relevant.map((c) => leaf(c.entry)));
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
        'Check only the supplied proposed (passage ID, code) pairs. Their earlier quotations could not be found in the answer. Reread the original language and decide independently whether each precise code and category fits. If an offered extract from that answer supports the code, return its extractId, passage id, exact approved code and a reason. The app will retrieve the original words. The preceding question is context only. A valid reference to an irrelevant extract is still unsupported. Return {"suggestions":[]} when evidence or category is uncertain. No other assignments are authorised.',
      context: {
        guide: { ...context.guide, vocabulary },
        passages: answers,
        proposedPairs: relevant.map(({ p, entry }) => ({
          id: p.id,
          code: entry.label,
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
  for (const row of corrected) {
    const c = candidate(row);
    if (!c || !unresolved.has(c.key) || fixed.has(c.key)) continue;
    const quote =
      row.extractId === undefined
        ? supportingQuote(c.p.text, row.quote)
        : extractsByPassage.get(c.p.id)?.get(row.extractId);
    if (!quote) continue;
    fixed.add(c.key);
    repairs.push({ ...row, code: c.entry.label, quote });
  }
  return [
    ...suggestions.filter((row) => {
      const c = candidate(row);
      return !c || !fixed.has(c.key) || supportingQuote(c.p.text, row.quote);
    }),
    ...repairs,
  ];
}
