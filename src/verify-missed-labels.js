import { checkedSuggestions, labelKey } from "./coding.js";
import { structuredAnswer } from "./bot-response.js";

function codeMeaning(entry) {
  return {
    code: entry.label,
    category: entry.category || "",
    definition: entry.definition,
    ...(entry.sourceLabel && { sublabel: entry.sourceLabel }),
  };
}

// Keep each comparison definition once per batch. A distant chapter of a
// codebook matters here only when it gives the same sublabel another meaning.
function nearbyMeanings(book, entries) {
  const wanted = new Set(entries);
  const leaf = (entry) => labelKey(entry.sourceLabel || entry.label);
  const leaves = new Set(entries.map(leaf));
  const parents = new Set(
    entries
      .filter((entry) => entry.category)
      .map((entry) => labelKey(entry.category)),
  );
  const positions = entries.map((entry) => book.indexOf(entry));
  const options = [];
  for (const [index, entry] of book.entries()) {
    if (wanted.has(entry)) continue; // Its meaning is already on a candidate.
    const shared = leaves.has(leaf(entry));
    if (!shared && !(entry.category && parents.has(labelKey(entry.category))))
      continue;
    const distance = Math.min(
      ...positions.map((position) => Math.abs(index - position)),
    );
    options.push({ entry, shared, distance });
  }
  options.sort(
    (a, b) => Number(b.shared) - Number(a.shared) || a.distance - b.distance,
  );
  const labels = [];
  let remaining = 10000;
  for (const { entry } of options) {
    const meaning = codeMeaning(entry);
    const size = JSON.stringify(meaning).length + 1;
    // Keep definitions whole: a trailing exclusion can change their meaning.
    if (size > remaining) continue;
    labels.push(meaning);
    remaining -= size;
    if (labels.length === 24) break;
  }
  return labels;
}

export async function verifyMissedSuggestions(
  context,
  rawSuggestions,
  requestTutor,
  checkpoint,
) {
  const { guide, passages } = context;
  if (guide.mode !== "deductive" || guide.reviewPass !== "missed")
    throw Error(
      "Evidence verification requires a missed-label check with an approved codebook.",
    );
  const excluded = {};
  const valid = checkedSuggestions(rawSuggestions, passages, guide, excluded);
  await checkpoint?.(valid, excluded);
  if (!valid.length) return [];
  const book = new Map(guide.vocabulary.map((entry) => [entry.label, entry]));
  const entries = [...new Set(valid.map((m) => book.get(m.code)))];
  const comparisonLabels = nearbyMeanings(guide.vocabulary, entries);
  const candidates = valid.map((m, i) => ({
    id: "v" + (i + 1),
    passageId: m.id,
    ...codeMeaning(book.get(m.code)),
    quote: m.quote,
  }));
  const used = new Set(valid.map((m) => m.id));
  const answers = passages
    .filter((p) => used.has(p.id))
    .map(({ id, text, precedingQuestion }) => ({
      id,
      text,
      ...(precedingQuestion ? { precedingQuestion } : {}),
    }));
  const ids = new Set(candidates.map((c) => c.id));
  let question =
    "Read the whole participant answer for each candidate. Compare its approved meaning with nearby alternatives in comparisonLabels or on other candidates: entries in its category and the same sublabel in other categories. Check what the words describe, who did it, and any conditions, corrections or uncertainty. An illustrative example is evidence for a general practice only if the speaker makes that link. Distinct meanings may coexist if each has support. If an alternative explains the quotation more closely and the proposed meaning lacks independent evidence, omit the candidate. A category, shared word or lack of information cannot establish a match. The keep array may contain only supplied candidate IDs. You may keep none. Never assign an alternative.";
  question += guide.confirmedCategory
    ? " The student has already established the topic in confirmedCategory. Read a brief answer as a reply about that topic even when the question is withheld. A speaker can identify the circumstances, means or purpose of a practice in a few words. Check whether the quoted words actually connect that detail to the practice, or merely mention it. Use the approved definition; when it is empty, interpret the sublabel in its category. Where a label gives alternative wordings, evidence for the applicable wording can suffice; honour any definition that requires several conditions. A second, independently supported aspect of the same practice can coexist with the first. Keep none if the connection is unclear."
    : " Check that the topic is established by the answer or the supplied preceding question, and the participant’s own words support the exact code in context.";
  for (let attempt = 0; attempt < 2; attempt++) {
    // Transport failures pause the draft. Only an unreadable verdict triggers
    // a second request for the same, already checked candidates.
    const response = await requestTutor({
      skill: "verifyCoding",
      question,
      context: {
        passages: answers,
        candidates,
        ...(comparisonLabels.length && { comparisonLabels }),
        ...(guide.confirmedCategory && {
          confirmedCategory: guide.confirmedCategory,
          assessQuote: true,
        }),
      },
    });
    let verdict;
    try {
      verdict = structuredAnswer(response, false);
    } catch {
      /* Retry malformed output once. */
    }
    if (
      verdict &&
      Object.keys(verdict).every(
        (key) =>
          key === "keep" || (key === "evidence" && guide.confirmedCategory),
      ) &&
      (verdict.evidence === undefined ||
        (verdict.evidence &&
          typeof verdict.evidence === "object" &&
          Object.keys(verdict.evidence).length === ids.size &&
          Object.entries(verdict.evidence).every(
            ([id, value]) => ids.has(id) && typeof value === "string",
          ))) &&
      Array.isArray(verdict.keep) &&
      verdict.keep.every((id) => ids.has(id)) &&
      new Set(verdict.keep).size === verdict.keep.length
    ) {
      const keep = new Set(verdict.keep);
      return valid.filter((_, i) => keep.has(candidates[i].id));
    }
    question +=
      " The previous verdict was unreadable. Follow the response format and use only unique supplied candidate IDs in keep. Leave keep empty if none pass.";
  }
  throw Error(
    "The bot could not verify the evidence in this batch. Your pending candidates are saved for another check.",
  );
}
