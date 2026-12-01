// Replace only an explicit group or interview reference. Keep the question,
// answer option, negation and counting unit in the student's own wording.
export function countClarification(question, kind, choices, canRead) {
  if (!choices.length) return;
  const slots = [];
  for (const prefix of question.matchAll(
    /\b(?:in|within|among|from|of|who prefer(?:red)?)\s+/giu,
  )) {
    const start = prefix.index + prefix[0].length;
    const tail = question.slice(start);
    const end = tail.search(
      /\s+\b(?:did(?:n['’]t)?|do|does|has|had|have|is|was|were|are|chose|choose|select(?:ed)?|pick(?:ed)?|tick(?:ed)?|answer(?:ed)?|say|said|gave|give|carry|carried|contain(?:ed)?|mention(?:ed)?|include(?:d)?|for|on|in|within|from|among|who|with|without|before|after|during|under|over|except|excluding)\b|[?!.]\s*$/iu,
    );
    const phrase = (end < 0 ? tail : tail.slice(0, end)).trimEnd();
    if (
      !phrase ||
      phrase.length > 100 ||
      (/^\d{4}$/u.test(phrase) &&
        !choices.some((name) => /\b\d{4}\b/u.test(name))) ||
      /[?!.;\n]|\b(?:not|except|excluding|without|before|after|during|than|who|where|between|aged|under|over|younger|older|never|only|always)\b/iu.test(
        phrase,
      ) ||
      /^(?:(?:all|the|our|some)\s+)*(?:respondents?|people|interviewees?|students?|participants?|passages?|answers?)$/iu.test(
        phrase,
      )
    )
      continue;
    slots.push({ start, phrase });
  }
  // “This interview” can also precede the unit without a preposition.
  if (
    kind === "interview" &&
    !slots.some((s) => /this (?:interview|transcript)/iu.test(s.phrase))
  ) {
    const match = /\bthis (?:interview|transcript)\b/iu.exec(question);
    if (match) slots.push({ start: match.index, phrase: match[0] });
  }
  for (const { start, phrase } of slots) {
    const before = question.slice(0, start);
    const after = question.slice(start + phrase.length);
    // Test the sentence shape before offering a choice. Validate the specific
    // selection again on click without scanning the full table for every name.
    if (choices.slice(0, 3).some((name) => canRead(before + name + after)))
      return { kind, before, after, phrase, choices };
  }
}
