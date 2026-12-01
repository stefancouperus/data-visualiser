import {
  categoryOptions,
  splitCategorySuggestions,
} from "./interview-category-review.js";
import { structuredAnswer } from "./bot-response.js";
import {
  approvedLabelLookup,
  labelKey,
  normaliseCodingReference,
} from "./coding.js";
import {
  linkedAnswerExtracts,
  readExtractCitations,
  recoverQuotations,
} from "./interview-quote-review.js";
import { verifyMissedSuggestions } from "./verify-missed-labels.js";

export async function requestInterviewCoding(
  context,
  requestTutor,
  verificationState,
) {
  const { guide } = context;
  const secondLook =
    guide.mode === "deductive" && guide.reviewPass === "missed";
  if (guide.confirmedCategory && !guide.vocabulary.length) return [];
  if (secondLook && verificationState?.pending) {
    const verified = await verifyMissedSuggestions(
      context,
      verificationState.pending,
      requestTutor,
      (rows, excluded) =>
        verificationState.checkpoint?.(
          rows,
          excluded,
          verificationState.unresolved || [],
        ),
    );
    return [...verified, ...(verificationState.unresolved || [])];
  }
  const discovering =
    guide.mode === "inductive" && guide.limits.newPerBatch > 0;
  const wire = linkedAnswerExtracts(context);
  let question =
    'Check every supplied passage against each approved code, including when the speaker expresses its meaning in different words. For each supported assignment give the exact passage ID, an exact verbatim quotation and a reason. Check for a separate second meaning within the per-passage limit. Leave unsupported passages uncoded. Reply with the requested JSON object. When there is no supported assignment, return {"suggestions":[]}.';
  if (guide.mode === "deductive") {
    question +=
      " Copy the approved label from guide.vocabulary in the codebook language. Copy a short, continuous phrase directly from the participant’s answer for the quotation, in its original language. Keep the speaker’s qualifications and final explanation in mind. Look for an explicit condition when the answer depends on circumstances. Never infer a rate from a list of examples.";
    question += guide.confirmedCategory
      ? " The student has already established the topic in guide.confirmedCategory, even when the interviewer’s words are withheld. A brief answer need not repeat that topic. Read what the participant says about it and choose a supplied sublabel only if the answer itself supports that meaning. The category link alone provides no evidence for a sublabel."
      : " Establish the topic from the answer or its supplied question before choosing a category. If the answer does not support a code, leave it uncoded.";
  }
  if (
    guide.mode === "deductive" &&
    guide.vocabulary?.some((entry) => entry.sourceLabel)
  )
    question +=
      " When a sublabel fits, return the full approved label from its entry. If the words support a shared sublabel but more than one category in the supplied vocabulary could fit, return only its bare sublabel with needsCategory:true, the exact quotation and a reason, so the student can choose the category.";
  if (discovering) {
    question = `Your task is open label discovery. The student has already requested new labels for new ideas and will decide which proposals to accept after this response. Read each participant’s words against the research focus. A previously unseen, well-supported answer belongs in suggestions: give it a new concise name, definition and exact quotation now. The ${guide.vocabulary.length} existing labels are available for genuinely equivalent meanings. You can create up to ${guide.limits.newPerBatch} NEW labels in this request. If an otherwise relevant passage does not fit an existing label, that is precisely when to create a new label. Return the requested JSON immediately.`;
  }
  if (context.passages?.some((p) => p.precedingQuestion))
    question +=
      " A precedingQuestion belongs to the interviewer. Read it only to identify the topic or category for its answer. The answer itself must support the code and supply the quotation. Never quote or code a precedingQuestion.";
  if (secondLook)
    question +=
      ' This is a second reading for missed approved labels. Read each answer, including answers that already have codes. Which distinct things does the speaker say? Check each relevant definition. An existing code may explain one part while another supported meaning remains uncovered. The codes and declinedCodes on each passage are settled; omit them. Return only additional meanings, with verbatim evidence and a reason. The limit is two additional codes per passage, irrespective of existing codes. There is no expected number of matches. Negation, a hypothetical example, the question alone or a shared keyword is insufficient unless the definition specifically allows it. If nothing has been missed, return {"suggestions":[]}.';
  if (wire.passages.some((p) => p.extracts?.length))
    question +=
      ' For answers with numbered extracts, read the participant extracts first. If an extract supports a sublabel within the confirmed topic, return {"id":"<passage id>","code":"<approved label>","extractId":"<its extract id>","reason":"<how the answer supports the sublabel>"} in suggestions. Omit the quote field for this form. Use an exact answer quote for passages without extracts. A relevant topic or extract number alone is insufficient.';
  // Some replies contain valid empty JSON followed by a request for permission
  // to propose the new label the student already requested.
  const asksPermission = (response) =>
    /(?:would you like|do you want|shall I|may I|should I|please confirm).{0,120}\b(?:propos\w*|add|introduc\w*|creat\w*|suggest\w*)\b.{0,35}\b(?:labels?|codes?|categor\w*)\b/is.test(
      response,
    );
  let correction = "";
  const allowed = approvedLabelLookup(guide.vocabulary || []);
  const passageIds = new Set(wire.passages.map((p) => p.id));
  for (let attempt = 0; attempt < 2; attempt++) {
    const answer = await requestTutor({
      skill: "coding",
      question: question + correction,
      context: wire,
    });
    let suggestions;
    try {
      suggestions = structuredAnswer(answer)?.suggestions;
    } catch {
      // Request a structured result for the same batch before pausing the draft.
    }
    if (!Array.isArray(suggestions)) {
      correction =
        ' Return only a JSON object with a suggestions array. If none of the passages qualify, return {"suggestions":[]}.';
      if (attempt)
        throw Error(
          "The bot could not format this batch for review. Your previous batches are saved.",
        );
      continue;
    }
    suggestions = suggestions.map(normaliseCodingReference);
    if (
      suggestions.length &&
      suggestions.every((row) => !passageIds.has(row?.id))
    ) {
      if (attempt)
        throw Error(
          "The bot could not identify the selected passages in this batch. Retry the batch to review its coding.",
        );
      correction =
        " Every proposed passage reference was unrecognised. Use the exact id property of a supplied passage for each suggestion, or return an empty suggestions array when none is supported.";
      continue;
    }
    suggestions = readExtractCitations(suggestions, wire.passages);
    // Some models translate every label to the language of the transcript.
    // Give that batch one chance to use the original spellings. The ordinary
    // validator still checks each result against the exact approved book.
    if (
      !attempt &&
      guide.mode === "deductive" &&
      allowed.size &&
      suggestions.length &&
      suggestions.every((s) => {
        if (typeof s?.code !== "string" || allowed.get(labelKey(s.code)))
          return false;
        const options = categoryOptions(guide, s.code);
        return (
          !options.length || (options.length === 1 && !guide.confirmedCategory)
        );
      })
    ) {
      correction =
        " The proposed names are outside the approved codebook. Recheck the evidence and copy the exact label from guide.vocabulary wherever it fits. Omit unsupported assignments.";
      continue;
    }
    if (guide.mode === "deductive" && suggestions.length)
      suggestions = await recoverQuotations(
        context,
        suggestions,
        allowed,
        requestTutor,
      );
    if (guide.mode === "deductive") {
      const { assignments, unresolved } = splitCategorySuggestions(
        suggestions,
        context.passages,
        guide,
      );
      if (secondLook) {
        const verified = await verifyMissedSuggestions(
          context,
          assignments,
          requestTutor,
          (rows, excluded) =>
            verificationState?.checkpoint?.(rows, excluded, unresolved),
        );
        return [...verified, ...unresolved];
      }
      return [
        ...(guide.confirmedCategory
          ? assignments.filter(
              (row) =>
                typeof row?.code === "string" &&
                allowed.get(labelKey(row.code)),
            )
          : assignments),
        ...unresolved,
      ];
    }
    if (!discovering || suggestions.length || !asksPermission(answer))
      return suggestions;
    correction =
      " The student has confirmed that you may draft new labels. Put every supported proposal in the suggestions array for review now. Leave it empty if the evidence does not support a code.";
    if (attempt)
      throw Error(
        "The bot asked for permission again instead of finishing this draft. Your coding choices are saved.",
      );
  }
}
