import { optionLevels } from "./survey-answers.js";

// Match only unambiguous response vocabularies. A response-only file never
// establishes which additional, unobserved choices the questionnaire offered.
const vocabularies = [
  [
    "agreement",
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
  ],
  [
    "agreement",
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
  ],
  [
    "frequency",
    [["never"], ["rarely", "seldom"], ["sometimes"], ["often"], ["always"]],
  ],
  ["frequency", [["nooit"], ["zelden"], ["soms"], ["vaak"], ["altijd"]]],
  [
    "satisfaction",
    [
      ["very dissatisfied"],
      ["dissatisfied"],
      ["somewhat dissatisfied"],
      ["neither satisfied nor dissatisfied", "neutral"],
      ["somewhat satisfied"],
      ["satisfied"],
      ["very satisfied"],
    ],
  ],
  [
    "satisfaction",
    [
      ["zeer ontevreden", "heel ontevreden"],
      ["ontevreden"],
      ["enigszins ontevreden"],
      [
        "niet tevreden en niet ontevreden",
        "noch tevreden noch ontevreden",
        "neutraal",
      ],
      ["enigszins tevreden"],
      ["tevreden"],
      ["zeer tevreden", "heel tevreden"],
    ],
  ],
  [
    "likelihood",
    [
      ["very unlikely"],
      ["unlikely"],
      ["somewhat unlikely"],
      ["neither likely nor unlikely", "neutral"],
      ["somewhat likely"],
      ["likely"],
      ["very likely"],
    ],
  ],
  [
    "likelihood",
    [
      ["zeer onwaarschijnlijk", "heel onwaarschijnlijk"],
      ["onwaarschijnlijk"],
      ["enigszins onwaarschijnlijk"],
      [
        "niet waarschijnlijk en niet onwaarschijnlijk",
        "noch waarschijnlijk noch onwaarschijnlijk",
        "neutraal",
      ],
      ["enigszins waarschijnlijk"],
      ["waarschijnlijk"],
      ["zeer waarschijnlijk", "heel waarschijnlijk"],
    ],
  ],
  [
    "intensity",
    [["very low"], ["low"], ["medium", "moderate"], ["high"], ["very high"]],
  ],
  [
    "intensity",
    [
      ["zeer laag", "heel laag"],
      ["laag"],
      ["gemiddeld", "matig"],
      ["hoog"],
      ["zeer hoog", "heel hoog"],
    ],
  ],
].map(([family, levels]) => ({
  family,
  middle: Math.floor(levels.length / 2),
  ranks: new Map(
    levels.flatMap((names, rank) => names.map((name) => [name, rank])),
  ),
}));

export function isUnrankedAnswer(value) {
  return /^(?:don['’]t know|do not know|no opinion|not applicable|prefer not to (?:answer|say)|weet (?:ik )?niet|geen mening|niet van toepassing)$/iu.test(
    String(value).trim(),
  );
}

function recognisedScale(levels) {
  if (levels.length < 2 || levels.length > 12) return null;
  const ranked = levels.filter((value) => !isUnrankedAnswer(value));
  if (ranked.length < 2) return null;
  const names = ranked.map((s) =>
    String(s).trim().toLowerCase().replace(/\s+/gu, " "),
  );
  for (const scale of vocabularies) {
    const ranks = names.map((name) => scale.ranks.get(name));
    if (ranks.includes(undefined) || new Set(ranks).size !== ranks.length)
      continue;
    const entries = ranked
      .map((value, i) => ({ value, rank: ranks[i] }))
      .sort((a, b) => a.rank - b.rank);
    return { ...scale, entries };
  }
  return null;
}

export function recognisedOrdinalScale(levels) {
  const scale = recognisedScale(levels);
  return scale
    ? [
        ...scale.entries.map((entry) => entry.value),
        ...levels.filter(isUnrankedAnswer),
      ]
    : null;
}

// A shortcut needs a real middle and at least two recorded options on each
// side. Preserve its wording as well as any non-substantive answers.
export function answerGroupShortcut(levels) {
  const scale = recognisedScale(levels);
  if (!scale || !scale.entries.some(({ rank }) => rank === scale.middle))
    return null;
  const sides = [
    scale.entries.filter(({ rank }) => rank < scale.middle),
    scale.entries.filter(({ rank }) => rank > scale.middle),
  ];
  if (sides.some((side) => side.length < 2)) return null;
  const groups = sides.map((side, index) => {
    const options = side.map((entry) => entry.value);
    const simpleAgreement =
      scale.family === "agreement" &&
      side.find(({ rank }) => rank === (index === 0 ? 1 : 5));
    const label = simpleAgreement ? simpleAgreement.value : options.join(" / ");
    return {
      label,
      options: levels.filter((value) => options.includes(value)),
    };
  });
  return { family: scale.family, groups };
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
