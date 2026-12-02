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
  const readFirst =
    closed && context.readBeforeCoding === true && !context.proposedPairs;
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
    return requiredObject(properties);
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
  const properties = {};
  if (readFirst) {
    properties.observations = requiredObject(
      Object.fromEntries(passages.map((p) => [p.id, text])),
    );
    const support = evidenceComparisons(guide, cited);
    if (support) properties.support = support;
  }
  properties.suggestions = {
    type: "array",
    items: forms.length === 1 ? forms[0] : { anyOf: forms },
  };
  return {
    type: "json_schema",
    json_schema: {
      name: "interview_coding_suggestions",
      strict: true,
      schema: requiredObject(properties),
    },
  };
}

function requiredObject(properties) {
  return {
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  };
}

// A short answer can express a complete thought. Compare alternatives one by
// one when a confirmed topic has several extracts to weigh, or on a second look.
function evidenceComparisons(guide, passages) {
  const book = guide.vocabulary;
  if (!guide.confirmedCategory || book.length < 2 || book.length > 12) return;
  const compared = passages.filter(
    (p) => p.extracts.length > 1 || guide.reviewPass === "missed",
  );
  if (!compared.length || compared.length * book.length > 36) return;
  const names = book.map((entry) => entry?.sourceLabel || entry?.label);
  if (
    names.some((name) => typeof name !== "string") ||
    new Set(names.map((name) => name.normalize("NFKC").trim().toLowerCase()))
      .size !== book.length ||
    names.join("").length * compared.length > 2000
  )
    return;
  const support = Object.create(null);
  for (const p of compared) {
    const settled = new Set([
      ...(Array.isArray(p.codes) ? p.codes : []),
      ...(Array.isArray(p.declinedCodes) ? p.declinedCodes : []),
    ]);
    const available = book.filter((entry) => !settled.has(entry.label));
    if (!available.length) continue;
    const evidence = {
      type: "string",
      enum: ["none", ...p.extracts.map((e) => e.id)],
    };
    support[p.id] = requiredObject(
      Object.fromEntries(
        available.map((entry) => [entry.sourceLabel || entry.label, evidence]),
      ),
    );
  }
  if (Object.keys(support).length) return requiredObject(support);
}
