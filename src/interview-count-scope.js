import { includedInterview } from "./coding-passages.js";
import { allCodes } from "./coding.js";
import { figurePresentation } from "./figure-edits.js";
import { mapSources } from "./interview-maps.js";
import { interviewMapCounts } from "./interview-map-reading.js";
import { originalPassages } from "./transcript-index.js";
import { countClarification } from "./count-clarification.js";

const words = (s) =>
  String(s)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const quoted = (s) => "“" + s + "”";
const clarify = (text) => ({
  title: "Check the interview selection",
  options: [text],
});
const questionHelp =
  "I couldn’t match the complete count request to this figure. Name one interview and the displayed label or label pair, or select the interview in the figure and ask again.";

// Unrecognised words can indicate a new interview, a group or a restriction.
const countWords = new Set(
  [
    "how many what percentage percent share proportion fraction count number please can could would you tell me show give",
    "of the all each both and original included selected current this my in within from for by on at with s as to",
    "did do does has had have is was were are a an carry carried carrying contain contained containing mention mentions mentioned include coded tagged labelled labeled",
    "code codes theme themes label labels appear appeared together occur occurred passage passages answer answers interview interviews transcript transcripts interviewee interviewees source sources group groups came come contribute contributed",
  ]
    .join(" ")
    .split(" "),
);
const pct = new Intl.NumberFormat("en-GB", {
  style: "percent",
  maximumFractionDigits: 1,
});

// Keep project names separate from the words that establish the unit and scope.
// Longest names win, so e.g. “Cedar West” does not also select “Cedar”.
function bindNames(d, v, a, question) {
  const { named } = figurePresentation(a, v);
  const keys = new Map();
  function add(kind, id, alias) {
    for (const name of [id, alias]) {
      const key = words(name);
      if (!key) continue;
      const previous = keys.get(key);
      if (previous && (previous.id !== id || previous.kind !== kind)) {
        keys.set(key, { kind: "ambiguous" });
      } else keys.set(key, { kind, id });
    }
  }
  const themes = v.task === "patterns" ? v.items || [] : allCodes(d);
  const labelDimension = a.interviewMap || a.groupLabel ? "groups" : "labels";
  const names = new Map(themes.map((id) => [id, named(labelDimension, id)]));
  for (const [id, label] of names) add("label", id, label);
  for (const id of d.sources) {
    const alias =
      a.themeComparison && !v.groupBy
        ? named("groups", id)
        : v.task === "one" && !a.interviewMap
          ? named("labels", id)
          : id;
    add("source", id, alias);
  }
  if (a.themeComparison && v.groupBy)
    for (const row of a.groupSizes || [])
      add("group", row.group, named("subgroups", row.group));

  let rest = " " + words(question) + " ";
  const found = { label: [], source: [], group: [], ambiguous: [] };
  for (const key of [...keys.keys()].sort((x, y) => y.length - x.length)) {
    if (!rest.includes(" " + key + " ")) continue;
    const { kind, id } = keys.get(key);
    found[kind].push(id);
    rest = rest.replaceAll(" " + key + " ", " @" + kind + " ");
  }
  return { rest, found, names };
}

// A count for an explicitly named interview is computed on demand in the
// browser. Never send a complete per-interview breakdown just to answer it.
export function scopedInterviewReading(d, v, a, question) {
  const reading = readInterview(d, v, a, question);
  if (!reading) return;
  const { unresolvedScope, resolvedSource, ...reply } = reading;
  if (!unresolvedScope) return reply;
  const grouped = a.themeComparison && v.groupBy;
  const choices = grouped
    ? (a.groupSizes || []).map((r) => r.group)
    : mapSources(includedInterview(d), v);
  const clarification = countClarification(
    question,
    grouped ? "group" : "interview",
    choices,
    (replacement) => {
      const reading = readInterview(d, v, a, replacement);
      if (!grouped) return reading?.resolvedSource === true;
      const { found } = bindNames(d, v, a, replacement);
      return !reading && found.group.length === 1 && found.label.length > 0;
    },
  );
  if (clarification) {
    reply.options = [
      `Which ${clarification.kind} should I use in place of “${clarification.phrase}”?`,
    ];
    reply.clarification = clarification;
  }
  return reply;
}

function readInterview(d, v, a, question) {
  const { rest, found, names } = bindNames(d, v, a, question);
  const labels = [...new Set(found.label)],
    sources = [...new Set(found.source)];
  if (
    found.ambiguous.length ||
    sources.length > 1 ||
    (sources.length && found.group.length)
  )
    return {
      ...clarify(
        "Please choose one interview in the figure and use an unambiguous label. Your wording matches more than one project name or selection.",
      ),
      unresolvedScope: true,
    };

  const range = rest.match(
    /\b(?:at |in )?(?:positions?|passages?) (\d+)(?: (?:to |through )?(\d+))?\b/u,
  );
  // A qualifier such as an unknown interview name, age, date, restriction or
  // negation must never disappear and leave a plausible-looking pooled count.
  const remainder = (range ? rest.replace(range[0], " ") : rest)
    .replace(/@(label|source|group)/gu, " ")
    .trim();
  if (remainder.split(/\s+/u).some((word) => word && !countWords.has(word)))
    return { ...clarify(questionHelp), unresolvedScope: true };
  if (range && a.interviewMap !== "sequence")
    return clarify(
      "Choose the passage-order map to count a particular range of positions.",
    );
  const included = includedInterview(d);
  const available = mapSources(included, v).filter(
    (s) =>
      !v.groupBy || String(included.metadata?.[s]?.[v.groupBy] ?? "").trim(),
  );
  let source = sources[0];
  if (!source && /\bthis (?:interview|transcript|source)\b/u.test(rest)) {
    if (available.length !== 1)
      return {
        ...clarify(
          "Which interview do you mean? Choose one under Focus on one interview, or use its name in your question.",
        ),
        unresolvedScope: true,
      };
    source = available[0];
  }
  // With no named subset, use the figure’s existing verified reading, including
  // theme-contribution shares and ranges on the passage-order map.
  if (!source) {
    if (
      a.themeComparison &&
      ((a.themeComparison.unit === "interviewShare" &&
        /\b(?:passages?|answers?)\b/u.test(rest)) ||
        (a.themeComparison.unit !== "interviewShare" &&
          /\bhow many (?:of the )?interviews\b/u.test(rest)))
    )
      return clarify(
        "The requested unit differs from this figure. Choose a passage or interview count for the comparison, then ask again.",
      );
    if (
      !a.interviewMap &&
      labels.length > 1 &&
      /\b(?:both|together|and)\b/u.test(rest) &&
      !/\beach\b/u.test(rest)
    )
      return clarify(
        "Choose the label overlap map to count where both selected labels occur together.",
      );
    return;
  }
  if (!available.includes(source))
    return clarify(
      quoted(source) +
        " is outside this figure’s selection. Change its filter to include this interview and ask again.",
    );
  if (
    !labels.length ||
    labels.length > 2 ||
    (labels.length === 1 && /\b(?:both|and)\b/u.test(rest)) ||
    v.task === "words"
  )
    return clarify(questionHelp);
  if (
    labels.length > 1 &&
    /@label.*\b(?:from|of|in|with)\b.*@label/u.test(rest)
  )
    return clarify(
      "Do you want passages carrying both labels? Ask for the two labels together in the named interview.",
    );
  const expectsShare =
    /\b(?:percentage|percent|proportion|share|fraction)\b/u.test(rest);
  const countText = rest
    .replace(
      /\b(?:in|within|from|for) (?:the )?(?:interview |transcript |source )?@source(?: s)?(?: interview| transcript)?/gu,
      " ",
    )
    .replace(/@source(?: s)? (?:transcript|interview)\b/gu, " ");
  const byInterview = /\b(?:interviews|interviewees|sources)\b/u.test(
    countText,
  );
  const byPassage = /\b(?:passages?|answers?)\b/u.test(countText);
  if (
    byInterview === byPassage ||
    (a.interviewMap && byInterview !== (a.mapUnit === "interviews"))
  )
    return clarify(
      "Specify whether you mean included passages or distinct interviews and use that counting unit in the figure.",
    );

  const title = "Count for " + quoted(source);
  const terms = labels.map((l) => quoted(names.get(l))).join(" and ");
  const contribution =
    /\b(?:came|come) from @source|@source contribute|@label (?:were|are) from @source/u.test(
      rest,
    );
  if (range) {
    const position =
      "at positions " + range[1] + (range[2] ? " to " + range[2] : "");
    const read = interviewMapCounts(
      a,
      (expectsShare ? "What percentage of" : "How many") +
        " passages carried " +
        terms +
        " " +
        position +
        "?",
      (s) => " " + words(s) + " ",
    );
    return read.length
      ? { title, options: read, resolvedSource: true }
      : clarify(
          "Use the full passage range printed in the map and one displayed label.",
        );
  }
  const subset = new Set(available);
  const passages = originalPassages(
    included.passages.filter((p) => subset.has(p.source)),
  );
  const own = passages.filter((p) => p.source === source);
  const matches = (p) => labels.every((l) => p.codes.includes(l));
  const n = byInterview
    ? Number(labels.every((label) => own.some((p) => p.codes.includes(label))))
    : own.filter(matches).length;
  let den = byInterview ? 1 : own.length;
  if (contribution && byInterview) {
    const labelled = labels.map(
      (label) =>
        new Set(
          passages.filter((p) => p.codes.includes(label)).map((p) => p.source),
        ),
    );
    den = available.filter((s) =>
      labelled.every((sources) => sources.has(s)),
    ).length;
  } else if (contribution) den = passages.filter(matches).length;
  if (!den)
    return {
      title,
      resolvedSource: true,
      options: [
        contribution
          ? "No " +
            (byInterview ? "interviews" : "included original passages") +
            " in this selection carried " +
            terms +
            "."
          : "There are no included original passages in " +
            quoted(source) +
            ".",
      ],
    };
  const unit = byInterview
    ? den === 1
      ? "interview"
      : "interviews"
    : "included original " + (den === 1 ? "passage" : "passages");
  const percent = expectsShare ? ` (${pct.format(n / den)})` : "";
  const reading = contribution
    ? `Of the ${den} ${unit} carrying ${terms}, ${n} came from ${quoted(source)}${percent}.`
    : `In ${quoted(source)}, ${n} of the ${den} ${unit} carried ${labels.length === 2 ? "both " : ""}${terms}${percent}.`;
  return { title, options: [reading], resolvedSource: true };
}
