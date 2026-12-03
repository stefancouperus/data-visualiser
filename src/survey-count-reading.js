const number = new Intl.NumberFormat("en-GB", { maximumSignificantDigits: 4 });
const quote = (value) => "“" + value + "”";
const words = (value) =>
  String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\bdidn['’]t\b/gu, "did not")
    .replace(/\b(dis)?agreed\b/gu, "$1agree")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

// Keep the interpretation of a count identical at intent detection and lookup.
export function countLead(text) {
  return text
    .trim()
    .replace(
      /^(?:(?:please|roughly|approximately|about)\s+|(?:could|can|would) you (?:please )?(?:(?:tell|show) (?:me|us) |say )?)+/iu,
      "",
    );
}

const questionMarker = "§question§",
  groupMarker = "§group§",
  answerMarker = "§answer§";

// Replace complete names, longest first, so that “Agree” is not a second
// answer inside “Strongly agree”. Keep the original data keys for the lookup.
function markNames(text, values, marker, allowed = () => true) {
  const found = new Set();
  const names = new Map();
  for (const value of values) {
    const name = words(value);
    if (!name) continue;
    names.set(
      name,
      names.has(name) && names.get(name) !== value ? null : value,
    );
  }
  for (const name of [...names.keys()].sort((a, b) => b.length - a.length)) {
    const pattern = new RegExp("(?<!\\S)" + name + "(?!\\S)", "gu");
    text = text.replace(pattern, (match, offset, input) => {
      if (!allowed(name, input.slice(0, offset))) return match;
      found.add(names.get(name));
      return marker;
    });
  }
  return { text, found };
}

function questionScope(text, questions) {
  const exact = markNames(text, questions, questionMarker);
  if (exact.found.size) return exact;
  // Accept a shorthand only inside a question reference and only when every
  // substantive word belongs to one unique heading in this figure.
  exact.text = text.replace(
    /\b(for|on|to|about|regarding) ([\p{L}\p{N} ]+?)(?= (?:in|among|within|from) |$)/gu,
    (match, preposition, phrase) => {
      const terms = phrase
        .split(" ")
        .filter(
          (t) =>
            ![
              "the",
              "our",
              "this",
              "that",
              "question",
              "item",
              "statement",
            ].includes(t),
        );
      const candidates = terms.length
        ? questions.filter((q) => {
            const heading = new Set(words(q).split(" "));
            return terms.every((t) => heading.has(t));
          })
        : [];
      if (candidates.length !== 1) return match;
      exact.found.add(candidates[0]);
      return preposition + " " + questionMarker;
    },
  );
  return exact;
}

function readCell(row, negative, answerBase) {
  const answer =
    quote(row.label) + (row.question ? " for " + quote(row.question) : "");
  const verb = negative ? "did not choose " : "chose ";
  const group = row.groupValue
    ? "In group " + quote(row.groupValue) + ", "
    : "";
  const den = answerBase ? row.groupAnswerTotal : row.den;
  const count = negative ? den - row.n : row.n;
  const within =
    den === 0
      ? group + "no one answered this question."
      : group +
        count +
        " of " +
        den +
        " people who answered " +
        verb +
        answer +
        " (" +
        number.format((100 * count) / den) +
        "%).";
  if (!answerBase || negative) return within;
  const across = row.den
    ? "Of the " +
      row.den +
      " people with a recorded group who chose " +
      answer +
      ", " +
      row.n +
      " belonged to " +
      quote(row.groupValue) +
      " (" +
      number.format((100 * row.n) / row.den) +
      "%)."
    : "No one with a recorded group chose " + answer + ".";
  return Number.isFinite(den) ? within + " " + across : across;
}

export function isSurveyCountView(view) {
  if (["box", "cumulative"].includes(view.settings?.chart)) return false;
  return (
    view.answerGroupings?.length ||
    view.surveyDistribution ||
    view.surveyProfile ||
    view.categoricalPattern ||
    (view.settings?.patternMode === "separate" &&
      view.records?.some((r) => r.fieldId))
  );
}

// Only emit a number when the complete request is accounted for. A remaining
// name, exclusion or qualifier must never turn into a wider positive count.
export function surveyCountReadings(view, request) {
  if (!view.records?.length || view.recordsTotal > view.records.length)
    return [];
  const distribution = view.surveyDistribution || view.surveyProfile;
  const records = distribution
    ? view.records
    : view.records.map((r) => ({
        ...r,
        question: r.fieldId ? r.group : view.x || "",
        groupValue: r.fieldId ? "" : r.group,
      }));
  if (records.some((r) => r.displayedAnswer && r.displayedAnswer !== r.label)) {
    const displayed = records.map((r) => ({ ...r, label: r.displayedAnswer ?? r.label }));
    return readSurveyCells(view, request, displayed);
  }
  return readSurveyCells(view, request, records);
}

function readSurveyCells(view, request, records) {
  const questions = [
    ...new Set(records.map((r) => r.question).filter(Boolean)),
  ];
  const answers = [...new Set(records.map((r) => r.label))];
  const groups = [...new Set(records.map((r) => r.groupValue).filter(Boolean))];
  const q = questionScope(words(countLead(request)), questions);
  const knownAnswers = new Set(answers.map(words));
  const g = markNames(
    q.text,
    groups,
    groupMarker,
    (name, before) =>
      !knownAnswers.has(name) ||
      /\b(?:in|within|among|from|of|prefer|preferred) (?:the )?(?:group )?$/u.test(
        before,
      ),
  );
  const a = markNames(g.text, answers, answerMarker);
  if (
    !a.found.size ||
    [q, g, a].some((v) => v.found.has(null)) ||
    g.found.size > 1
  )
    return [];
  const eachQuestion = /\b(?:for|on) each (?:selected )?question\b/u.test(
    a.text,
  );
  if (questions.length > 1 && !q.found.size && !eachQuestion) return [];
  const remainder = a.text
    .replace(
      /\b(?:for|on|to|about|regarding) (?:the )?§question§(?: (?:question|item|statement))?/gu,
      " ",
    )
    .replace(/\b(?:for|on) each (?:selected )?question\b/gu, " ")
    .replace(
      /\b(?:in|from|among|within|of|for) (?:the )?(?:group )?§group§(?: group)?/gu,
      " ",
    )
    .replace(/\bwho (?:prefer|preferred) §group§/gu, " ")
    .replace(
      /§group§(?= (?:respondents?|participants?|students?|people)\b)/gu,
      " ",
    )
    .replace(/\b(?:in|for) each (?:sub)?group\b/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  const query = remainder.match(
    /^(?:how many|what (?:percentage|percent|proportion|share|fraction)|count)(?: (?:of|the|our|survey|people|respondents?|participants?|students?|answers?|responses?|records?|who))*(?: did)? (not )?(?:(?:choose|chose|select|selected|pick|picked|tick|ticked|answer|answered|say|said|prefer|preferred|give|gave|report|reported) )?(?:the (?:answer|option) )?§answer§(?: and §answer§)*$/u,
  );
  if (!query) return [];
  const negative = Boolean(query[1]);
  if (negative && a.found.size !== 1) return [];
  const rows = records.filter(
    (r) =>
      a.found.has(r.label) &&
      (!q.found.size || q.found.has(r.question)) &&
      (!g.found.size || g.found.has(r.groupValue)),
  );
  if (!rows.length || rows.length > 12) return [];
  // Two categories can be given identical display text in Edit visual.
  // They are still different answers; the caption alone cannot identify one.
  const identities = rows.map((r) => JSON.stringify([r.question, r.groupValue, r.label]));
  if (new Set(identities).size !== rows.length) return [];
  const answerBase = view.percentBase === "answer";
  if (
    negative &&
    answerBase &&
    rows.some((r) => !Number.isFinite(r.groupAnswerTotal))
  )
    return [];
  return [rows.map((r) => readCell(r, negative, answerBase)).join(" ")];
}
