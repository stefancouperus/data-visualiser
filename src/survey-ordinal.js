import { optionLevels } from "./survey-answers.js";

// Match only unambiguous response vocabularies. A response-only file never
// establishes which additional, unobserved choices the questionnaire offered.
const vocabularies = [
  [
    [
      "strongly disagree",
      "fully disagree",
      "completely disagree",
      "totally disagree",
    ],
    ["disagree"],
    ["somewhat disagree", "slightly disagree"],
    ["neither agree nor disagree", "neutral"],
    ["somewhat agree", "slightly agree"],
    ["agree"],
    ["strongly agree", "fully agree", "completely agree", "totally agree"],
  ],
  [
    ["helemaal mee oneens", "helemaal oneens", "zeer mee oneens"],
    ["mee oneens", "oneens"],
    ["enigszins mee oneens", "enigszins oneens"],
    [
      "niet mee eens en niet mee oneens",
      "niet eens en niet oneens",
      "neutraal",
    ],
    ["enigszins mee eens", "enigszins eens"],
    ["mee eens", "eens"],
    ["helemaal mee eens", "helemaal eens", "zeer mee eens"],
  ],
  [["never"], ["rarely", "seldom"], ["sometimes"], ["often"], ["always"]],
  [["nooit"], ["zelden"], ["soms"], ["vaak"], ["altijd"]],
  [
    ["very dissatisfied"],
    ["dissatisfied"],
    ["somewhat dissatisfied"],
    ["neither satisfied nor dissatisfied", "neutral"],
    ["somewhat satisfied"],
    ["satisfied"],
    ["very satisfied"],
  ],
  [
    ["very unlikely"],
    ["unlikely"],
    ["somewhat unlikely"],
    ["neither likely nor unlikely", "neutral"],
    ["somewhat likely"],
    ["likely"],
    ["very likely"],
  ],
  [["very low"], ["low"], ["medium", "moderate"], ["high"], ["very high"]],
].map(
  (scale) =>
    new Map(scale.flatMap((names, rank) => names.map((name) => [name, rank]))),
);

export function isUnrankedAnswer(value) {
  return /^(?:don['’]t know|do not know|no opinion|not applicable|prefer not to (?:answer|say)|weet (?:ik )?niet|geen mening|niet van toepassing)$/iu.test(
    String(value).trim(),
  );
}

export function recognisedOrdinalScale(levels) {
  if (levels.length < 2 || levels.length > 12) return null;
  const ranked = levels.filter((value) => !isUnrankedAnswer(value));
  if (ranked.length < 2) return null;
  const names = ranked.map((s) =>
    String(s).trim().toLowerCase().replace(/\s+/g, " "),
  );
  for (const scale of vocabularies) {
    const ranks = names.map((name) => scale.get(name));
    if (
      ranks.every((rank) => rank !== undefined) &&
      new Set(ranks).size === names.length
    ) {
      const known = ranked
        .map((value, i) => ({ value, rank: ranks[i] }))
        .sort((a, b) => a.rank - b.rank);
      return [
        ...known.map((item) => item.value),
        ...levels.filter(isUnrankedAnswer),
      ];
    }
  }
  return null;
}

// Earlier projects stored only observed questionnaire labels, and some raw
// imports stored a recognised scale in respondent order. Preserve a deliberate
// field order and the actual response strings during either kind of restoration.
export function restoreSurveyScales(table) {
  for (const field of table.fields) {
    if (field.type === "multiple") continue;
    if (field.answerLabels?.length) {
      field.levels = optionLevels(field);
      continue;
    }
    if (field.type !== "category" || field.optionOrderConfirmed) continue;
    const ranked = recognisedOrdinalScale(field.levels);
    if (!ranked || ranked.every((value, i) => value === field.levels[i]))
      continue;
    const observed = [
      ...new Set(
        table.rows
          .map((row) => row[field.id])
          .filter((value) => value != null && value !== ""),
      ),
    ];
    if (
      observed.length === field.levels.length &&
      observed.every((value, i) => value === field.levels[i])
    )
      field.levels = ranked;
  }
}
