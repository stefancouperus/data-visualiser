// The workspace already gives each passage chunk a short ID; selected chat
// passages use their saved IDs. Both must survive the round trip unchanged.
export function codingFormat(context) {
  const { passages, guide } = context || {};
  if (
    !Array.isArray(passages) ||
    !passages.length ||
    passages.some(
      (p) =>
        typeof p?.id !== "string" ||
        !p.id ||
        typeof p.text !== "string" ||
        (p.extracts !== undefined &&
          (!Array.isArray(p.extracts) ||
            p.extracts.some((e) => !e || typeof e.id !== "string" || !e.id))),
    ) ||
    new Set(passages.map((p) => p.id)).size !== passages.length
  )
    return;
  const text = { type: "string" };
  const choice = (values) => ({ type: "string", enum: [...new Set(values)] });
  const closed = guide?.mode === "deductive";
  const vocabulary = Array.isArray(guide?.vocabulary) ? guide.vocabulary : [];
  // A repeated sublabel can still be proposed without selecting a branch.
  // The student's category review resolves it before assignment.
  const codes = vocabulary
    .map((row) => row?.label)
    .filter((label) => typeof label === "string" && label.length);
  if (closed && !codes.length) return;
  const leaves = new Set(),
    sharedLeaves = new Set();
  for (const row of vocabulary) {
    const leaf = row?.sourceLabel;
    if (!leaf) continue;
    const key = leaf.toLowerCase().replace(/\s+/gu, " ").trim();
    if (leaves.has(key)) sharedLeaves.add(leaf);
    leaves.add(key);
  }
  function rowFormat(passages, evidence) {
    const properties = {
      id: choice(passages.map((p) => p.id)),
      code: closed ? choice([...codes, ...sharedLeaves]) : text,
      ...evidence,
      reason: text,
      ...(!closed && { definition: text }),
      ...(closed &&
        sharedLeaves.size > 0 && { needsCategory: { type: "boolean" } }),
    };
    return {
      type: "object",
      properties,
      required: Object.keys(properties),
      additionalProperties: false,
    };
  }
  const quoted = passages.filter((p) => !p.extracts?.length);
  const cited = passages.filter((p) => p.extracts?.length);
  const forms = [];
  if (quoted.length) forms.push(rowFormat(quoted, { quote: text }));
  if (cited.length)
    forms.push(
      rowFormat(cited, {
        extractId: choice(cited.flatMap((p) => p.extracts.map((e) => e.id))),
      }),
    );
  return {
    type: "json_schema",
    json_schema: {
      name: "interview_coding_suggestions",
      strict: true,
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["suggestions"],
        properties: {
          suggestions: {
            type: "array",
            items: forms.length === 1 ? forms[0] : { anyOf: forms },
          },
        },
      },
    },
  };
}
