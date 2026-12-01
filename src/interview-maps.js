import { figurePresentation } from "./figure-edits.js";

// Supply original, included passages in transcript order. Saved quotations and
// sections of one long answer have already been folded into the parent passage.
export function mapSources(dataset, view) {
  return dataset.sources.filter(
    (source) =>
      !view.filter ||
      (view.filter === "source"
        ? source
        : dataset.metadata?.[source]?.[view.filter]) === view.value,
  );
}

function labelsByInterview(passages, sources, themes) {
  const selected = new Set(themes);
  const bySource = new Map(sources.map((source) => [source, new Set()]));
  for (const p of passages) {
    const codes = bySource.get(p.source);
    for (const code of p.codes) if (selected.has(code)) codes.add(code);
  }
  return bySource;
}

function selectedPassages(dataset, view) {
  const sources = new Set(mapSources(dataset, view));
  return dataset.passages.filter((passage) => sources.has(passage.source));
}

export function interviewMap(dataset, view, themes) {
  const sequence = view.chart === "sequence";
  const byInterview = !sequence && view.patternMode === "interviews";
  if (view.groupBy || (!byInterview && view.patternMode !== "passages"))
    throw Error(
      "Choose Explore themes within passages and clear the grouping to use this map.",
    );
  if (themes.length < (sequence ? 1 : 2))
    throw Error(
      sequence
        ? "Choose at least one theme for this map."
        : "Choose at least two themes to explore their overlap.",
    );
  const sources = mapSources(dataset, view);
  if (sequence && sources.length !== 1)
    throw Error("Choose one interview to see where its themes appear.");
  const passages = selectedPassages(dataset, view);
  const n = passages.length;
  const themeIndices = new Map(themes.map((name, i) => [name, i]));
  const rangeSize = Math.max(1, Math.ceil(n / 12));
  const columns = sequence
    ? Array.from({ length: Math.ceil(n / rangeSize) }, (_, i) => {
        const start = i * rangeSize + 1,
          end = Math.min(n, start + rangeSize - 1);
        return {
          label: start === end ? String(start) : start + "–" + end,
          start,
          end,
        };
      })
    : themes.map((label) => ({ label }));
  const counts = themes.map(() => Array(columns.length).fill(0));
  const observations = byInterview
    ? [...labelsByInterview(passages, sources, themes).values()]
    : passages.map((p) => p.codes);
  for (const [i, codes] of observations.entries()) {
    const present = [...new Set(codes)]
      .filter((t) => themeIndices.has(t))
      .map((t) => themeIndices.get(t));
    for (const row of present) {
      if (sequence) counts[row][Math.floor(i / rangeSize)]++;
      else for (const column of present) counts[row][column]++;
    }
  }
  const scope =
    sources.length === 1 ? sources[0] : sources.length + " interviews";
  const reviewed = passages.filter((p) => p.reviewed).length;
  const explanation = sequence
    ? "Columns follow the order of included passages in the imported transcript. For an export of highlights, they follow the order of the supplied highlights. " +
      (rangeSize === 1
        ? "Each column is one passage."
        : "Each column covers up to " +
          rangeSize +
          " consecutive passages. A cell counts the passages in that range carrying the row label.")
    : byInterview
      ? "The diagonal counts interviews containing each label. Other cells count interviews containing both labels. The two labels can occur in different passages of the same interview. Each interview counts once per pair."
      : "The diagonal counts passages carrying each label. Other cells count passages carrying both labels, including passages with additional labels. Each pair appears twice, once on either side of the diagonal.";
  const summary = {
    interviewMap: view.chart,
    mapUnit: byInterview ? "interviews" : "passages",
    title:
      view.title ||
      (sequence
        ? "Labels through " + scope
        : (byInterview
            ? "Labels in the same interview · "
            : "Labels in the same passage · ") + scope),
    matrixAxes: [
      "Selected labels",
      sequence ? "Included passage order" : "The same labels, in row order",
    ],
    selectedLabels: themes,
    unit: byInterview
      ? "Number of interviews"
      : "Number of included original passages",
    records: themes.flatMap((group, row) =>
      columns.map((column, j) => ({
        group,
        ...column,
        n: counts[row][j],
        value: counts[row][j],
        den: sequence ? column.end - column.start + 1 : observations.length,
      })),
    ),
    n: observations.length,
    points: [],
    excerpt: [],
    note:
      explanation +
      " " +
      reviewed +
      " of " +
      n +
      " included original passages reviewed. A label on multiple quotations in one passage counts once.",
  };
  if (view.figureEdits) {
    const { named } = figurePresentation(summary, view);
    const aliases = themes
      .map((id) => [id, named("groups", id)])
      .filter(([id, name]) => id !== name);
    if (aliases.length) summary.mapLabelAliases = aliases;
  }
  return summary;
}

export function mapEvidence(dataset, view, cell) {
  const passages = selectedPassages(dataset, view);
  const sequence = view.chart === "sequence";
  const range = sequence ? passages.slice(cell.start - 1, cell.end) : passages;
  const themes = sequence
    ? [cell.group]
    : [...new Set([cell.group, cell.label])];
  if (view.chart === "overlap" && view.patternMode === "interviews") {
    const bySource = labelsByInterview(
      passages,
      mapSources(dataset, view),
      themes,
    );
    const matchingSources = new Set(
      [...bySource]
        .filter(([, codes]) => themes.every((label) => codes.has(label)))
        .map(([source]) => source),
    );
    return {
      themes,
      passages: passages.filter(
        (p) =>
          matchingSources.has(p.source) &&
          themes.some((t) => p.codes.includes(t)),
      ),
    };
  }
  return {
    themes,
    passages: range.filter((p) => themes.every((t) => p.codes.includes(t))),
  };
}

// Resolve explicit requests about the current selection locally. A prompt that
// specifies different labels or a new subset goes through normal resolution.
export function selectedInterviewMapRequest(question, dataset, current) {
  const prompt = question
    .toLowerCase()
    .trim()
    .replace(
      /^(?:(?:could|can|would) you\s+)?(?:please\s+)?(?:draw|show|make|create|plot|map)\s+(?:me\s+)?/u,
      "",
    )
    .replace(/[?!.]+$/u, "");
  const overlap =
    /^(?:(?:a|the|an) )?(?:(?:theme|label|code) )?overlap (?:map|matrix)(?: (?:of|for) (?:my |the |these )?(?:selected )?(?:labels|themes|codes))?$|^where (?:my |the |these )?(?:selected )?(?:labels|themes|codes) overlap$/u.test(
      prompt,
    );
  const sequence =
    /^(?:a |the )?(?:passage[- ]order (?:map|chart)|labels through (?:this|an|the) interview)$|^where (?:my |the |these )?(?:selected )?(?:themes|codes|labels) (?:occur|appear) (?:in|through|along) (?:this|the) (?:interview|transcript)$/u;
  const map = overlap
    ? "overlap"
    : sequence.test(prompt) &&
        !/\b(?:excluding|only|except|instead)\b/u.test(prompt)
      ? "sequence"
      : null;
  if (!map) return null;
  const items =
    current.task === "patterns"
      ? current.items || []
      : current.task === "two"
        ? [...new Set([current.x, current.y].filter(Boolean))]
        : current.task === "one" && current.x
          ? [current.x]
          : [];
  if (items.length < (overlap ? 2 : 1))
    return {
      action: "answer",
      explanation: overlap
        ? "Select at least two project labels to see which passages carry both."
        : "Select at least one project label to follow through the interview.",
    };
  if (current.groupBy && current.task === "patterns")
    return {
      action: "answer",
      explanation:
        "Choose Individual interviews under Compare by group to draw this map for the selected passages.",
    };
  if (!overlap && mapSources(dataset, current).length !== 1)
    return {
      action: "answer",
      explanation:
        "Choose the interview under Focus on one interview so the map follows one transcript in order.",
    };
  return {
    action: "draw",
    task: "patterns",
    patternMode:
      overlap &&
      current.task === "patterns" &&
      current.patternMode === "interviews"
        ? "interviews"
        : "passages",
    items,
    groupBy: "",
    chart: map,
  };
}
