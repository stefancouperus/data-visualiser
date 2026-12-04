import { figureExportControl } from "./figure-export-controls.js";
import { sharedSurveyScale } from "./survey-profile.js";
import { mapSources } from "./interview-maps.js";
import { chartPurpose, chartUnitOptions } from "./chart-purpose.js";
import { pendingQualtricsPreviews } from "./qualtrics-previews.js";
import { canImport, workingDatasets, methodLabels } from "./project-method.js";
import { includedInterview } from "./coding-passages.js";
import { hasDefinedOptions, optionLevels, isSingleAnswerField } from "./survey-answers.js";
import { displayAnswerOptions, hasCombinedAnswers } from "./answer-option-groups.js";
import { answerGroupControl } from "./answer-option-groups-ui.js";
import { roleChoices } from "./variable-roles.js";
import { originalPassages } from "./transcript-index.js";
import { termHelp } from "./term-help.js";
import { figureStyles, styleFor, paletteOptions } from "./figure-styles.js";
import { esc } from "./chart.js";
import { button as b, opts, select, input, table, icon, pict } from "./ui.js";
import { kinds, allCodes } from "./analysis.js";
import { gapGroups } from "./survey-gap.js";
import { supportsBoxPlot } from "./box-plot.js";
import { dataCount } from "./project.js";
import { isInterview } from "./interviews.js";
import {
  groupChoices,
  patternChoices,
  patternModes,
  extraSurveyPatternCharts,
  selectionLimit,
} from "./patterns.js";
export function landing(local, method = "") {
  const choices = [
    ["table", "table", "Table or spreadsheet", "CSV, TSV or Excel"],
    [
      "coded",
      "check",
      "Coded or annotated text",
      "Documents and spreadsheets with your own labels",
    ],
    [
      "text",
      "text",
      "Written responses or documents",
      "Uncoded text, Word documents or a column of answers",
    ],
  ].filter(([route]) => canImport(method, route));
  return `<div class="hero"><h1>${method ? "Add files to this " + methodLabels[method].toLowerCase() + " project" : "Data visualiser"}</h1><p>${method ? "Return to Home to start a different project." : "visualising and interpreting your survey or interview data"}</p></div>
    <div class="choices">
      ${
        canImport(method, "survey")
          ? `<section class="choice" aria-labelledby="survey-upload-heading">${pict("survey")}<h2 id="survey-upload-heading">Survey data</h2>
        <p>Read questions, scales and responses from your survey.</p>
        <div class="action-row">${b("upload", "Upload Qualtrics export", "", 'data-route="survey"')}</div></section>`
          : ""
      }
      ${
        canImport(method, "interview")
          ? `<section class="choice" aria-labelledby="interview-upload-heading">${pict("text")}<h2 id="interview-upload-heading">Interview data</h2>
        <p>Build a shared codebook or check labels you already applied.</p>
        <div class="action-row">${b("upload", "Upload uncoded transcripts", "", 'data-route="interview"')}${b("paste-transcript", "Paste a transcript")}${b("upload", "Upload coded interviews", "", 'data-route="coded"')}${b("upload", "Choose a transcript folder", "plain", 'data-route="interview-folder"')}${method === "interview" ? b("upload", "Add participant information", "plain", 'data-route="participant-information"') : ""}</div></section>`
          : ""
      }
    </div><details class="other-files" data-chart-options="other-files"><summary>Other file types</summary><div class="list">${choices
      .map(([r, i, t, s]) =>
        b(
          "upload",
          icon(i) +
            "<span><strong>" +
            t +
            "</strong><small>" +
            s +
            "</small></span>",
          "",
          'data-route="' + r + '"',
        ),
      )
      .join("")}</div></details>
    <details id="project-drop" data-chart-options="saved-project">
      <summary>Open a saved project</summary>
      <div class="project-open">
        <div class="action-row">${b("open", icon("project") + " Choose project file")}</div>
        <small>Choose your project ZIP or an earlier JSON file. You can also drop it here.</small>
      </div>
    </details>
    <section class="card" id="coding-copies" aria-labelledby="device-projects-heading">
      <h2 id="device-projects-heading">${method ? "Recent projects" : "Projects on this device"}</h2>
      ${local ? b("deviceOpen", "Resume on this device", "plain") : ""}
      <div data-project-list><p>Checking this browser for saved projects…</p></div>
    </section>`;
}
export function datasetSelect(p) {
  const choices = workingDatasets(p);
  if (choices.length < 2) return "";
  return `<label>Current dataset<select id="dataset">${opts(
    choices.map((d) => [d.id, d.name + " · " + dataCount(d)]),
    p.active,
  )}</select></label>`;
}
export function previewNotice(d) {
  const preview = pendingQualtricsPreviews(d);
  if (!preview) return "";
  return `<fieldset class="survey-preview-choice"><legend>Qualtrics preview responses</legend><p>${preview.count} of ${d.rows.length} records are practice responses created while testing this survey. Should they count in your analysis?</p><div class="action-row">${b("qualtrics-previews", "Exclude previews", "", 'data-choice="exclude"')}${b("qualtrics-previews", "Keep previews", "", 'data-choice="keep"')}</div></fieldset>`;
}
export function surveyMissingNotice(d) {
  return d.qual &&
    d.fields.some((f) => f.type !== "metadata" && f.levels.includes("-99"))
    ? '<p class="check-item">Your export contains −99, which currently counts as an answer. If this means a skipped question, export again with “Recode seen but unanswered questions” switched off.</p>'
    : "";
}
export function check(d) {
  d = includedInterview(d);
  if (d.kind === "text") {
    const originals = originalPassages(d.passages);
    return `<section class="card"><h2>Have we matched your codes to the right passages?</h2><p>${d.sources.length} listed sources · ${originals.length} passages · ${allCodes(d).length} codes</p>${table(
      ["Source", "Original passage", "Codes"],
      originals
        .slice(0, 150)
        .map((p) => [p.source, p.text, p.codes.join("; ")]),
    )}<div class="bar">${b("sources", "Check source list")}${d.originals ? b("original", "Read original transcript") : ""}${b("renamecode", "Rename or merge a code")}${b("link", "Link source information")}</div></section>`;
  }
  return `<section class="card"><div class="topline"><h2>${d.qual ? "Review your questionnaire" : "Review your table"}</h2></div><p>${d.rows.length} ${esc(d.unit)} records · ${d.fields.length} columns. Import details and optional adjustments.</p>${table(
    ["Question", "Sample answers"],
    d.fields
      .filter((f) => f.type !== "metadata" && f.levels.length > 0)
      .slice(0, 3)
      .map((f) => [f.label, f.levels.slice(0, 3).join(" · ")]),
  )}${"<details><summary>Seeing question codes or numbers, or missing answer options?</summary><p>Add the matching Qualtrics questionnaire (.qsf) to show every offered answer in questionnaire order, including choices nobody selected. A response-only file shows the options recorded for each question.</p>" + b("surveylabels", "Add questionnaire labels") + "</details>"}<details><summary>Review fields and import settings</summary>${b("unit", "Change record unit")}${d.fields.map((f) => `<details class="check-item"><summary>${esc(f.label)} <small> · ${esc(f.type)}</small></summary><p>Original column: ${esc(f.raw)}. Example values: ${esc(f.levels.slice(0, 5).join(" · "))}</p>${b("field", "Edit field", "", 'data-field="' + f.id + '"')}</details>`).join("")}<div class="bar">${b("combinetables", "Combine with another table")}${b("exclude", "Exclude records by value")}${b("multi", "Group multiple-answer columns")}${b("tocorpus", "Mark a column as written answers")}</div>${d.rules.map((r, i) => `<p>Exclude ${esc(d.fields.find((f) => f.id === r.field)?.label)} = ${esc(r.value)} ${b("delrule", "Remove", "plain", 'data-i="' + i + '"')}</p>`).join("")}</details></section>`;
}
export function available(d, v) {
  if (d.kind === "text" && v.task === "words") return ["table"];
  if (d.openAnswers && v.task === "themes") return ["bars", "dots", "table"];
  if (answerMatrix(d, v)) {
    const chosen = new Set(v.items);
    const stackable =
      chosen.size > 0 &&
      (v.percentBase === "answer" ||
        !d.fields.some((f) => chosen.has(f.id) && f.type === "multiple"));
    return [
      "grid",
      "table",
      "dots",
      ...(stackable ? ["stack"] : []),
      "bars",
      ...(sharedSurveyScale(d, v) ? ["profile"] : []),
    ];
  }
  if (themeMatrix(d, v)) {
    const measure = v.groupBy ? v.themeUnit : v.sourceMeasure;
    return [
      ...(measure === "themeShare" ? ["stack"] : []),
      "grid",
      "table",
      "dots",
      "bars",
    ];
  }
  if (
    isInterview(d) &&
    v.task === "patterns" &&
    ["passages", "interviews"].includes(v.patternMode)
  ) {
    const items = new Set(v.items || []);
    const sources = mapSources(includedInterview(d), v);
    return [
      ...(!v.groupBy && items.size > 1 ? ["overlap"] : []),
      ...(!v.groupBy &&
      v.patternMode === "passages" &&
      items.size &&
      sources.length === 1
        ? ["sequence"]
        : []),
      "bars",
      "dots",
      "table",
    ];
  }
  if (v.task === "patterns")
    return d.kind === "text" && v.patternMode === "sources" && !v.groupBy
      ? ["grid", "bars", "table"]
      : [
          "bars",
          "dots",
          ...extraSurveyPatternCharts(d, v),
          ...(sharedSurveyScale(d, v) ? ["profile"] : []),
          "table",
        ];
  if (v.task === "model") return ["model"];
  if (d.kind === "text") {
    if (v.task === "group") return ["presence", "grid", "table"];
    if (v.task === "two") return ["bars", "dots", "table"];
    return ["bars", "dots", "table", "excerpts"];
  }
  const x = d.fields.find((f) => f.id === v.x),
    y = d.fields.find((f) => f.id === v.y);
  if (!x) return ["table"];
  if (x.type === "text" || x.roles?.includes("open")) return ["excerpts"];
  if (v.task === "one" && x.type === "number")
    return [
      "hist", "box", "cumulative", "bars", "dots",
      ...(hasDefinedOptions(x) || hasCombinedAnswers(d, v) ? ["stack"] : []),
      "table",
    ];
  const c = ["bars", "dots", "table"];
  if (x.type !== "multiple") c.push("stack");
  if (y && v.task !== "one") c.push("grid", "small");
  if (supportsBoxPlot(x, y, v.task)) c.push("box", "cumulative");
  if (v.task === "group" && gapGroups(d, v).length === 2) c.push("gap");
  if (y?.type === "number" && ["number", "date"].includes(x.type))
    c.push("scatter", "line");
  if (
    x.type === "number" &&
    y?.type === "number" &&
    x.id !== y.id &&
    !v.z &&
    ["two", "group"].includes(v.task)
  )
    c.push("density");
  return c;
}
function answerMatrix(d, v) {
  return (
    d.kind === "table" &&
    v.task === "patterns" &&
    v.groupBy &&
    v.patternMode === "separate"
  );
}
function themeMatrix(d, v) {
  return isInterview(d) && v.task === "patterns" && v.patternMode === "sources";
}
// The full renderer also supports figures from earlier projects and explicit
// chart requests. Offer the clearest choices for the current question first.
export function chartChoices(d, v, compatible = available(d, v)) {
  let choices;
  if (answerMatrix(d, v))
    choices = ["grid", "profile", "dots", "stack", "bars", "table"];
  else if (themeMatrix(d, v)) {
    const contribution =
      (v.groupBy ? v.themeUnit : v.sourceMeasure) === "themeShare";
    const single = d.sources.length === 1 || v.filter === "source";
    choices = contribution
      ? ["stack", "grid", "dots", "bars", "table"]
      : single
        ? ["bars", "dots", "table"]
        : ["grid", "dots", "bars", "table"];
  } else if (
    isInterview(d) &&
    v.task === "patterns" &&
    ["passages", "interviews"].includes(v.patternMode)
  )
    choices = compatible;
  else if (v.task === "patterns")
    choices = [
      "bars",
      "profile",
      "dots",
      ...extraSurveyPatternCharts(d, v),
      "table",
    ];
  else if (d.kind === "text")
    choices =
      v.task === "one"
        ? ["bars", ...(isInterview(d) ? ["dots"] : []), "excerpts", "table"]
        : compatible;
  else {
    const x = d.fields.find((f) => f.id === v.x);
    const y = d.fields.find((f) => f.id === v.y);
    const optionCount =
      x && v.answerGroups?.[x.id]?.length
        ? displayAnswerOptions(d, { ...v, chart: "bars" }, x).length
        : x?.levels.length;
    if (v.task === "model" || !x) choices = compatible;
    else if (x.type === "text" || x.roles?.includes("open"))
      choices = ["excerpts"];
    else if (v.task === "one")
      choices =
        x.type === "number"
          ? ["hist", "box", "cumulative", "table"]
          : [
              "bars",
              "dots",
              ...(optionCount <= 12 ? ["stack"] : []),
              "table",
            ];
    else if (v.task === "group" && x.type === "number" && y?.type === "number")
      choices = ["box", "cumulative", "scatter", "density"];
    else if (y?.type === "number" && ["date", "number"].includes(x.type))
      choices =
        x.type === "date" ? ["scatter", "line"] : ["scatter", "density"];
    else if (supportsBoxPlot(x, y, v.task))
      choices = ["box", "cumulative", "table"];
    else
      choices = [
        ...(v.task === "group" && optionCount <= 6 ? ["stack"] : []),
        "grid",
        "dots",
        "gap",
        "bars",
        "small",
        "table",
      ];
    const combined = hasCombinedAnswers(d, v);
    if (
      x?.type === "number" &&
      (hasDefinedOptions(x) || combined) &&
      ["one", "two", "group"].includes(v.task)
    ) {
      // Keep grouped bars available when revisiting the original numerical scale.
      const categorical = ["bars", "dots"];
      if (optionCount <= (v.task === "one" ? 12 : 6)) categorical.push("stack");
      if (v.task !== "one") categorical.push("grid", "small");
      choices = [...new Set(combined
        ? [...categorical, "table", ...choices]
        : [...choices, ...categorical])];
    }
  }
  const offered = choices.filter((id) => compatible.includes(id));
  return offered.length ? offered : compatible;
}
export function adaptChart(d, view, options = available(d, view)) {
  if (options.includes(view.chart)) return "";
  if (
    view.chart === "gap" &&
    view.task === "group" &&
    options.includes("stack")
  ) {
    view.chart = "stack";
    view.measure = "percent";
    return "The gap chart needs two groups with usable answers. Stacked bars now show the percentages within each group.";
  }
  view.chart = chartChoices(d, view, options)[0];
  return "";
}
export function themeUnitSelector(d, v, comparingThemes) {
  const unit = comparingThemes && chartUnitOptions(d, v);
  if (unit)
    return select(
      unit.key,
      "Show for each interview",
      unit.choices,
      unit.selected,
    );
  return v.groupBy && v.patternMode === "sources"
    ? select(
        "themeUnit",
        comparingThemes ? "Show for each group" : "Count a theme once per",
        [
          [
            "interviews",
            comparingThemes
              ? "Percentage of interviews mentioning the theme"
              : d.openAnswers
                ? "Respondent"
                : "Interview",
          ],
          [
            "passages",
            comparingThemes
              ? "Percentage of passages carrying the theme"
              : "Passage",
          ],
          ...(comparingThemes
            ? [["themeShare", "Share of each theme’s passages"]]
            : []),
        ],
        v.themeUnit || "interviews",
      )
    : "";
}
function patternPicker(d, v, i, staged) {
  const text = d.kind === "text",
    items = v.items || [],
    rawChoices = patternChoices(d, v);
  const withRoles = (pairs, role) => {
    if (text) return pairs;
    const allowed = new Set(pairs.map(([id]) => id));
    return roleChoices(
      d.fields.filter((f) => allowed.has(f.id)),
      role,
    );
  };
  const choices = withRoles(rawChoices, "outcome");
  const noun = text ? "themes" : "questions";
  const groups = withRoles(
    groupChoices(d, !text && items.length > 1 ? [] : items, v),
    "grouping",
  );
  const comparingThemes = themeMatrix(d, v);
  const grouping = select(
    "groupBy",
    "Compare by group",
    [
      ["", comparingThemes ? "Individual interviews" : "Everyone together"],
      ...groups,
    ],
    v.groupBy || "",
  );
  const units =
    !comparingThemes || staged ? themeUnitSelector(d, v, comparingThemes) : "";
  const itemPicker = `<fieldset class="pick-items"><legend>${text ? "Tick the themes you want to see together" : "Which questions do you want to compare?"}</legend>
    <small>${items.length} selected · choose up to ${selectionLimit}. ${text && items.length === 1 ? "Tick another to see a pattern across them." : staged ? "Apply your selection when ready." : "The figure updates as you tick."}</small>
    ${choices.length > 8 ? `<input type="search" aria-label="Find ${noun}" data-find-items="${i}" placeholder="Find ${noun}…">` : ""}
    <div class="item-list">${choices.map(([id, label]) => `<label class="tick"><input type="checkbox" data-item="${esc(id)}" ${items.includes(id) ? "checked" : items.length >= selectionLimit || (!text && id === v.groupBy) ? "disabled" : ""}>${esc(label)}</label>`).join("")}</div>
    </fieldset>`;
  if (!text) {
    const reading = v.groupBy
      ? select(
          "surveyReading",
          "What would you like to see?",
          [
            ["group", "How answers differ between groups"],
            ["answer", "Which groups gave each answer"],
            ["together", "Which answers people gave together"],
          ],
          v.patternMode === "together" ? "together" : v.percentBase || "group",
        )
      : select(
          "patternMode",
          "What would you like to see?",
          [
            ["separate", "How people answered each question"],
            ["together", "Which answers people gave together"],
          ],
          v.patternMode,
        );
    const overlayMode =
      v.chart === "profile" && v.groupBy
        ? select(
            "profileSeries",
            "What should share the same plot?",
            [
              ["questions", "Questions within each group"],
              ["groups", "Groups within each question"],
            ],
            v.profileSeries || "questions",
          )
        : "";
    return `<div class="pattern-setup survey-setup">${itemPicker}${grouping}${termHelp("group", d, v)}${reading}${overlayMode}</div>`;
  }
  if (isInterview(d)) {
    const modes = [
      ["sources", "Compare how often each theme appears"],
      ["passages", "Explore themes within passages"],
      ["interviews", "Which themes occur in the same interview?"],
    ];
    const focus =
      v.patternMode === "passages" &&
      !v.groupBy &&
      d.sources.length > 1 &&
      (!v.filter || v.filter === "source")
        ? "<label>Focus on one interview<select data-interview-focus>" +
          opts(
            [
              ["", "All interviews"],
              ...d.sources.map((source) => [source, source]),
            ],
            v.filter === "source" ? v.value : "",
          ) +
          "</select></label><small>Choose one interview to follow its themes in transcript order.</small>"
        : "";
    return `<div class="pattern-setup">${itemPicker}${grouping}${termHelp("group", d, v)}${b("addgroups", "Add interview groups", "plain", 'data-i="' + i + '"')}${units}${select("patternMode", "What would you like the figure to show?", modes, v.patternMode)}${focus}</div>`;
  }
  return `<div class="pattern-setup">${itemPicker}${select(
    "patternMode",
    "What would you like the figure to show?",
    patternModes(true, !!d.openAnswers).map(([mode, label]) => [
      mode,
      v.groupBy && mode === "sources"
        ? "How common is each theme in each group?"
        : label,
    ]),
    v.patternMode,
  )}${grouping}<small>${d.openAnswers ? "Respondents who share the selected survey answer form a group." : "Interviews that share the same recorded detail form a group."} Choose “Everyone together” to skip this split.</small>${termHelp("group", d, v)}${b("addgroups", d.openAnswers ? "Edit respondent groups" : "Add interview groups", "plain", 'data-i="' + i + '"')}${units}</div>`;
}
const chartLabels = {
  profile: "Answer overlay",
  box: "Box plot",
  cumulative: "Cumulative percentage",
  gap: "Gap chart",
  bars: "Bars",
  dots: "Dots",
  table: "Table",
  stack: "Shares",
  grid: "Heatmap",
  hist: "Histogram",
  density: "Response density",
  scatter: "Scatterplot",
  line: "Line chart",
  small: "Panels",
  presence: "Presence",
  excerpts: "Passages",
};
const surveyChartLabels = {
  profile: "Answer overlay",
  grid: "Heatmap",
  table: "Data table",
  dots: "Dot plot",
  stack: "Answer mix",
  bars: "Bar chart",
};
const surveyChartHints = {
  grid: "Scan the colour and percentages across the groups.",
  table: "Read the count and total behind each percentage.",
  dots: "Compare the percentages on the same scale.",
  stack: "See how all the answers add up within each group.",
  bars: "Compare the horizontal bars for each answer on the same 0–100% scale.",
};
const interviewChartHints = {
  grid: "Read across each theme to compare interviews or groups.",
  table: "Read the counts behind each comparison.",
  dots: "Compare each theme on a shared scale.",
  bars: "Compare theme values using horizontal bars.",
  stack:
    "Each horizontal bar shows which interviews or groups contributed passages carrying one theme.",
};
function purposeGroups(options, d, v, button, showHeading = true) {
  const groups = new Map();
  for (const key of options) {
    const purpose = chartPurpose(d, v, key);
    const id = purpose?.id || "evidence";
    if (!groups.has(id))
      groups.set(id, { title: purpose?.label || "Read passages", keys: [] });
    groups.get(id).keys.push(key);
  }
  return [...groups]
    .map(
      ([id, { title, keys }]) =>
        `<div class="chart-purpose-set" data-chart-purpose="${id}" role="group" aria-label="${esc(title)}">${showHeading ? `<strong class="chart-purpose-label">${esc(title)}</strong>` : ""}<div class="purpose-chart-buttons">${keys.map(button).join("")}</div></div>`,
    )
    .join("");
}
function comparisonChartTools(options, d, view, i, interview, staged) {
  const unit =
    interview && !staged
      ? `<div class="chart-units">${themeUnitSelector(d, view, true)}</div>`
      : "";
  const buttons = purposeGroups(
    options,
    d,
    view,
    (key) => {
      const groupMix =
        !interview && key === "stack" && view.percentBase === "answer";
      const label = interview
        ? key === "stack"
          ? "Theme sources"
          : kinds[key]
        : groupMix
          ? "Group mix"
          : surveyChartLabels[key];
      return b(
        "charttype",
        icon(key) + " " + label,
        "",
        `data-i="${i}" data-chart="${key}" title="${esc(chartHint(key, d, view))}" aria-pressed="${view.chart === key}"`,
      );
    },
    false,
  );
  return `<div class="comparison-chart-tools" role="group" aria-label="Change visualisation">${unit}${buttons}</div>`;
}
export function chartHint(key, d, v) {
  if (key === "profile")
    return "Overlay the percentage choosing each response on a shared scale. Select a point to see its respondents.";
  if (answerMatrix(d, v)) {
    if (key === "stack" && v.percentBase === "answer")
      return "Each bar shows which groups made up the people who gave one answer.";
    return surveyChartHints[key];
  }
  if (themeMatrix(d, v)) return interviewChartHints[key];
  if (d.kind === "table" && v.task === "patterns" && !v.groupBy) {
    if (key === "grid")
      return v.patternMode === "separate"
        ? "Read across questions that use the same answer scale. Each percentage uses the people who answered that question."
        : "Each cell counts people who gave both answers. Click a cell to read their responses.";
    if (key === "stack")
      return "Read each question as one bar totalling 100% of the people who answered it.";
  }
  if (key === "overlap" && v.patternMode === "interviews")
    return "Each cell counts the interviews in which both labels occur. The labels can occur in different passages. The diagonal counts interviews mentioning each label.";
  const hints = {
    overlap:
      "Each cell counts original passages carrying both labels. The diagonal counts passages carrying each label.",
    sequence:
      "Read from left to right in transcript order. Each cell counts passages carrying the label in that part of the interview.",
    density:
      "See where pairs of numerical answers cluster. Darker cells contain more responses. Click a cell to read the records.",
    bars: "Compare amounts by reading bar lengths from the same starting point.",
    dots: "Compare values by their positions on the same scale.",
    stack:
      "Read each segment as a share of the people who answered within that group.",
    grid: "Scan the rows and columns for larger and smaller values.",
    hist: "See where numerical answers cluster and how widely they spread.",
    box: "Compare the middle answer, the middle half and the full range of numerical answers.",
    cumulative:
      "See the percentage of numerical answers at or below each value. Each group uses its own total.",
    scatter:
      "Each point pairs two values from one record. Look for clusters or a relationship.",
    line: "Follow the values in order along the horizontal axis.",
    gap: "Compare two groups’ percentages for each answer.",
    presence: "See which themes appear in each interview.",
    small: "Compare groups in separate panels with a common scale.",
    table: "Read the exact values for this selection.",
    excerpts: "Read the words people used in their original context.",
  };
  return hints[key] || "";
}
function chartTools(options, current, i, d, v) {
  const unit = chartUnitOptions(d, v);
  const controls = unit
    ? `<div class="chart-units" role="group" aria-label="Show counts or percentages">${unit.choices
        .map(([value, name]) =>
          b(
            "chartmeasure",
            esc(name),
            "",
            `data-i="${i}" data-unit="${value}" aria-pressed="${unit.selected === value}"`,
          ),
        )
        .join("")}</div>`
    : "";
  const buttons = purposeGroups(options, d, v, (key) =>
    b(
      "charttype",
      icon(key) + "<span>" + esc(chartLabels[key]) + "</span>",
      "",
      `data-i="${i}" data-chart="${key}" aria-label="${esc(kinds[key])}" title="${esc(chartHint(key, d, v))}" aria-pressed="${current === key}"`,
    ),
  );
  return `<div class="chart-tools" role="group" aria-label="Change visualisation">${controls}${buttons}</div>`;
}
function groupingSelect(key, label, options, value) {
  // A restored view can still refer to an old multiple-answer grouping.
  // Keep its chart paused and its picker explicitly unselected until corrected.
  const missing = !options.some(([id]) => id === value);
  return `<label>${esc(label)}<select data-key="${key}">${missing ? '<option value="" disabled selected>Choose a single-answer question</option>' : ""}${opts(options, value)}</select></label>`;
}
export function selectionControls(d, v, i, staged, preview = false) {
  const text = d.kind === "text",
    fields = text
      ? []
      : d.fields.filter(
          (f) =>
            f.type !== "metadata" &&
            (f.levels.length || [v.x, v.y, v.outcome].includes(f.id)),
        ),
    closedFields = fields.filter((f) => !f.roles?.includes("open")),
    choices = roleChoices(
      v.task === "two" || v.task === "group" ? closedFields : fields,
      "outcome",
    ),
    codes = text ? allCodes(d) : [];
  const modelFields = fields.filter(
    (f) =>
      f.type === "number" ||
      (["category", "ordered"].includes(f.type) && f.levels.length === 2),
  );
  const tasks = text
    ? [
        [
          "one",
          codes.length
            ? "Find a theme"
            : d.openAnswers
              ? "Read written answers"
              : "Read interview passages",
        ],
        ["words", "Count words in passages"],
        ...(d.openAnswers && codes.length
          ? [["themes", "Compare themes across answers"]]
          : []),
        ...(codes.length
          ? [
              [
                "patterns",
                codes.length > 1
                  ? "Look across several themes"
                  : "Compare a theme by group",
              ],
            ]
          : []),
        ...(codes.length
          ? [
              [
                "group",
                d.openAnswers ? "Compare respondents" : "Compare interviews",
              ],
            ]
          : []),
        ...(isInterview(d) && codes.length > 1
          ? [["overlap-map", "Where do labels overlap?"]]
          : []),
        ...(isInterview(d) && codes.length
          ? [["sequence-map", "Follow labels through one interview"]]
          : []),
        ...(codes.length > 1
          ? [
              [
                "two",
                isInterview(d)
                  ? "Compare two themes (alone or together)"
                  : "Find overlapping themes",
              ],
            ]
          : []),
      ]
    : [
        ["one", "Explore one question"],
        ...(patternChoices(d, v).length > 1
          ? [
              ["patterns", "Look across several questions"],
              ...(fields.filter(
                (f) =>
                  !f.roles?.includes("open") &&
                  ["ordered", "number", "category"].includes(f.type) &&
                  f.levels.length,
              ).length >= 2
                ? [["survey-profile", "Overlay answer distributions"]]
                : []),
            ]
          : []),
        ...((closedFields.length > 1 &&
          closedFields.some(isSingleAnswerField)) ||
        ["group", "two"].includes(v.task)
          ? [
              ["group", "Compare groups"],
              ["two", "Connect two questions"],
            ]
          : []),
        ...(modelFields.length &&
        (closedFields.filter((f) => f.type !== "multiple").length > 1 ||
          v.task === "model")
          ? [["model", "Explore several factors"]]
          : []),
      ];
  const setup =
    v.task === "patterns"
      ? patternPicker(d, v, i, staged)
      : v.task === "model"
        ? select(
            "outcome",
            "Which result do you want to understand?",
            roleChoices(modelFields, "outcome"),
            v.outcome,
          )
        : text
          ? ["group", "themes"].includes(v.task)
            ? ""
            : v.task === "words" && !codes.length && !v.x
              ? ""
              : select(
                  "x",
                  v.task === "words"
                    ? "Which passages should count?"
                    : "Choose a theme or code",
                  [
                    ...(["one", "words"].includes(v.task)
                      ? [["", "All passages"]]
                      : []),
                    ...(v.task === "words" && v.x && !codes.includes(v.x)
                      ? [[v.x, v.x + " (theme removed)"]]
                      : []),
                    ...codes,
                  ],
                  v.x,
                )
          : select(
              "x",
              v.task === "group"
                ? "Which answers do you want to compare?"
                : "Choose a question or column",
              choices,
              v.x,
            );
  const second =
    v.task === "two" || (!text && v.task === "group")
      ? (text ? select : groupingSelect)(
          "y",
          text
            ? "Choose another theme"
            : v.task === "group"
              ? d.unit === "response"
                ? "Which question splits respondents into groups?"
                : "Which column splits the rows into groups?"
              : "Choose a second question",
          text
            ? codes.filter((c) => c !== v.x)
            : roleChoices(
                fields.filter((f) => f.id !== v.x && isSingleAnswerField(f)),
                v.task === "group" ? "grouping" : "explanatory",
              ),
          v.y,
        )
      : "";
  const taskValue =
    d.kind === "table" && v.chart === "profile"
      ? "survey-profile"
      : isInterview(d) &&
          v.task === "patterns" &&
          ["overlap", "sequence"].includes(v.chart)
        ? v.chart + "-map"
        : v.task;
  return `${tasks.length > 1 ? select("task", "What would you like to find out?", tasks, taskValue) : ""}
  <div class="selection-tools"><div class="formgrid">${setup}${second}</div>
  ${!text && v.task === "group" && d.unit === "response" ? "<small>People who gave the same answer to the second question form one group. Compare how those groups answered the first question.</small>" : ""}
  ${["group", "two", "model"].includes(v.task) && (!text || codes.length) ? termHelp("group", d, v) : ""}
  ${text ? termHelp("theme", d, v) : ""}
  ${v.task === "model" ? "<p>Choose the result you want to understand and the factors to compare. Regression estimates how each factor relates to that result while holding the other selected factors constant.</p>" : ""}
  ${
    v.task === "model"
      ? `<fieldset class="wide"><legend>Which factors might help explain this result?</legend>${roleChoices(
          fields.filter(
            (f) =>
              f.id !== v.outcome &&
              f.type !== "text" &&
              (f.type !== "multiple" || v.predictors?.includes(f.id)),
          ),
          "explanatory",
        )
          .map(
            ([id, label]) =>
              `<label class="tick"><input type="checkbox" data-predictor="${id}" ${(v.predictors || []).includes(id) ? "checked" : ""}>${esc(label)}</label>`,
          )
          .join(
            "",
          )}</fieldset>${d.fields.find((f) => f.id === v.outcome)?.type !== "number" ? select("positive", "Which answer do you want to predict?", d.fields.find((f) => f.id === v.outcome)?.levels || [], v.positive) : ""}<details class="wide"><summary>Advanced regression settings</summary><label class="tick"><input type="checkbox" data-interaction ${v.interaction ? "checked" : ""}>Interaction between first two selected predictors</label><small>Use Compare two views to fit and inspect a second specification.</small></details>`
      : ""
  }</div>
  ${preview ? "" : ` ${staged ? "<small>Apply your selection to update the visual.</small>" : ""}<div class="action-row step-actions apply-selection">${b("applyselection", staged ? "Apply selection to visual" : "Confirm selection and view visual", "primary", 'data-i="' + i + '"')} ${staged ? b("discardselection", "Discard changes", "plain", 'data-i="' + i + '"') : ""}</div>`}`;
}
export function panel(
  d,
  v,
  i,
  comparing = false,
  draft = null,
  confirmedName = "",
) {
  const text = d.kind === "text",
    side = i ? "Right" : "Left",
    fields = text
      ? []
      : d.fields.filter(
          (f) =>
            f.type !== "metadata" &&
            !f.roles?.includes("open") &&
            f.levels.length,
        ),
    choices = fields.map((f) => [f.id, f.label]);
  const compatible = available(d, v);
  const changedChart = adaptChart(d, v, compatible);
  const options = chartChoices(d, v, compatible);
  if (!options.includes(v.chart)) options.push(v.chart);
  const meta = text
    ? [...new Set(Object.values(d.metadata || {}).flatMap(Object.keys))]
    : [];
  const fv = v.filter
    ? text
      ? v.filter === "source"
        ? d.sources
        : Object.values(d.metadata || {}).map((m) => m[v.filter])
      : optionLevels(d.fields.find((f) => f.id === v.filter))
    : [];
  let readingHint = chartHint(v.chart, d, v);
  if (v.task === "words")
    readingHint =
      "Select a word to read where it appears. A word repeated by one person can be frequent across the whole selection.";
  else if (v.task === "patterns" && v.items?.length)
    readingHint +=
      " Select a " +
      (v.chart === "grid" ? "cell" : "row") +
      " to read the " +
      (text ? "passages" : "responses") +
      " behind it.";
  if (changedChart) readingHint = changedChart;
  const interviewMatrix = themeMatrix(d, v);
  const matrix = answerMatrix(d, v) || interviewMatrix;
  const questions =
    !text && (draft || v).task !== "patterns" ? patternChoices(d, draft || v) : [];
  const canCompare =
    questions.length > 0 &&
    groupChoices(d, [], draft || v).some(
      ([id]) => questions.length > 1 || questions[0][0] !== id,
    );
  const compareEntry = canCompare
    ? `<div class="compare-entry">${b("surveycompare", icon("grid") + " Compare questions by group", "", 'data-i="' + i + '"')}<small>Choose one or more questions and see how each group answered.</small></div>`
    : isInterview(d) &&
        (draft || v).task !== "patterns" &&
        patternChoices(d).length
      ? `<div class="compare-entry">${b("themecompare", icon("grid") + " Compare themes", "", 'data-i="' + i + '"')}<small>${d.sources.length === 1 ? "Choose themes to see which recur or appear together in a passage." : "Choose themes to compare across individual interviews or groups."}</small></div>`
      : "";
  const purpose = chartPurpose(d, v);
  const currentPurpose = purpose
    ? `<div class="chart-purpose-current" data-current-purpose="${purpose.id}"><strong>${esc(purpose.label)}</strong><span>${esc(purpose.question)}</span></div>`
    : "";
  const chartPicker =
    !matrix && options.length > 1
      ? `<details class="chart-picker"><summary aria-label="Chart type · ${esc(kinds[v.chart])}">${icon(v.chart)} Chart type · ${esc(chartLabels[v.chart])}</summary>${chartTools(options, v.chart, i, d, v)}</details>`
      : "";
  return `<section class="plotcard ${comparing ? "comparison-card" : "explore-card"}${!comparing && confirmedName && !text ? " survey-figure-ready" : ""}" data-panel="${i}">${comparing ? `<div class="view-heading"><h2>${side} view</h2><span>${esc(kinds[v.chart])}</span></div><details data-chart-options="edit-${i}"><summary>Change ${side.toLowerCase()} view</summary>` : ""}
  <div class="selection-editor">${confirmedName && !text ? "" : compareEntry}${confirmedName ? `<div class="topline"><p><strong>${text ? "Confirmed selection" : "In this figure"}</strong><br>${esc(confirmedName)}</p>${b("editselection", d.kind === "table" ? "Adjust this view" : "Change selection", "", "data-i=" + i)}</div>` : selectionControls(d, draft || v, i, !!draft)}</div>
  ${comparing ? "</details>" : ""}
  <div class="live-figure"><div class="figure-toolbar"><strong tabindex="-1" id="figure-heading${i}">Current visual</strong><div class="figure-actions">${chartPicker}${b("editfigure", icon("edit") + " Edit visual", "", 'data-i="' + i + '"')}${b("savevisual", icon("save") + " Save visual", "", 'data-i="' + i + '"')}</div>
  </div>${currentPurpose}${text ? "" : answerGroupControl(d, v, i)}${matrix ? comparisonChartTools(options, d, v, i, interviewMatrix, !!draft && !confirmedName) : ""}<div class="figure-stage"><div class="graphic" id="graphic${i}"></div></div>${readingHint ? "<small>" + readingHint + "</small>" : ""}<div id="modeldetails${i}"></div><div class="figure-evidence action-row">${matrix && v.items?.length ? b("botpatterns", icon("bot") + " Spot patterns", "", 'data-i="' + i + '"') : ""}${b("describechart", icon("bot") + " Ask about this visual", "", 'data-i="' + i + '"')}${text ? b("passages", d.openAnswers ? "Read and code written answers" : "Read and code passages", "", 'data-i="' + i + '"') : b("answers", "Read underlying responses", "", 'data-i="' + i + '"')}</div></div>
  <details data-chart-options="${i}"><summary>Chart settings</summary><div class="selection-mode"><label class="tick"><input type="checkbox" data-stage-selection="${i}" ${draft ? "" : "checked"}>Update the visual as I select</label></div>${b("figurestyle", "Figure style · " + figureStyles[styleFor(v.style)].label, "", 'data-i="' + i + '"')}${!text ? b("variables", d.fields.some((f) => f.roles?.length) ? "Review question roles" : "Choose question roles") : ""}${termHelp("percent", d, v)}<div class="formgrid">
 ${
   !chartUnitOptions(d, v) &&
   v.task !== "patterns" &&
   !text &&
   !["model", "scatter", "line", "stack", "excerpts", "box", "gap"].includes(
     v.chart,
   )
     ? select(
         "measure",
         "Show",
         [
           ["count", "Counts"],
           [
             "percent",
             v.task === "one"
               ? "Percent of valid responses"
               : "Percent within each group",
           ],
         ],
         v.measure,
       )
     : text &&
         v.task !== "themes" &&
         v.task !== "patterns" &&
         v.task !== "group" &&
         v.chart !== "excerpts" &&
         v.task !== "words"
       ? select(
           "measure",
           "Count",
           [
             ["passages", "Coded passages"],
             ["sources", "Sources containing the code"],
           ],
           v.measure,
         )
       : ""
 }
 ${
   text && v.task === "words"
     ? select(
         "wordLanguage",
         "Leave out common words in",
         [
           ["both", "Dutch and English"],
           ["nl", "Dutch"],
           ["en", "English"],
           ["none", "Keep all words"],
         ],
         v.wordLanguage || "both",
       )
     : ""
 }
 ${v.chart === "scatter" || v.chart === "line" ? groupingSelect("z", "Colour by", [["", "One series"], ...fields.filter((f) => f.id !== v.x && f.id !== v.y && isSingleAnswerField(f)).map((f) => [f.id, f.label])], v.z || "") : ""}
 </div><details data-chart-options="${i}-appearance"><summary>Filters and appearance</summary>${termHelp("filter", d, v)}<div class="formgrid">${select("filter", "Keep a subset", [["", "All records"], ...(text ? [["source", "Source"], ...meta] : choices)], v.filter)}${
   v.filter
     ? select(
         "value",
         "Keep this value",
         [...new Set(fv)].filter((x) => x != null),
         v.value,
       )
     : ""
 }${select(
   "palette",
   "Colour palette",
   paletteOptions,
   v.palette,
 )}${v.chart === "excerpts" ? input("query", "Find text", v.query) : ""}</div>${b("resetview", "Reset this view", "plain", 'data-i="' + i + '"')}</details>
 </details>
 </section>`;
}
export function readingDownloads(interview) {
  return (
    '<div class="action-row">' +
    b("worklog", "View project log") +
    b("wordreport", "Download Word report") +
    b("report", "Download readable report") +
    (interview ? b("codedword", "Download coded interviews (.docx)") : "") +
    "</div><small>The Word report includes the activity log and saved findings. The printable HTML report also shows the figures.</small>"
  );
}
function savedFigures(p, interview) {
  const single = p.savedVisuals.map((saved, i) => {
    const dataset = p.datasets.find((d) => d.id === saved.dataset);
    return `<div class="topline check-item"><div><strong>${esc(saved.name)}</strong><small>${esc(dataset?.name || "")}</small></div>${b("loadvisual", "Open visual", "", `data-i="${i}"`)}</div>`;
  });
  if (interview) {
    for (const [i, prior] of p.saved.entries()) {
      const buttons = prior.views.map((view, side) =>
        b(
          "loadcompfigure",
          side ? "Open second figure" : "Open first figure",
          "",
          `data-i="${i}" data-side="${side}"` +
            (view.title ? ` title="${esc(view.title)}"` : ""),
        ),
      );
      single.push(
        `<div class="topline check-item"><div><strong>${esc(prior.name)}</strong><p>${esc(prior.note || "")}</p></div><div class="action-row">${buttons.join("")}</div></div>`,
      );
    }
  }
  const comparisons =
    !interview && p.saved.length
      ? `<div class="card"><h2>Saved comparisons</h2>${p.saved.map((s, i) => `<div class="topline check-item"><div><strong>${esc(s.name)}</strong><p>${esc(s.note)}</p></div><div>${b("loadcomp", "Open", "", `data-i="${i}"`)} ${b("dupcomp", "Duplicate", "", `data-i="${i}"`)}</div></div>`).join("")}</div>`
      : "";
  return (
    (single.length
      ? `<div class="card"><h2>Saved visuals</h2>${single.join("")}</div>`
      : "") + comparisons
  );
}
export function saveScreen(p) {
  const interview = isInterview(p.datasets.find((d) => d.id === p.active));
  const saveProject = `<section class="card save-task" aria-labelledby="save-project-heading"><h2 id="save-project-heading">Save your project</h2><p>The ZIP includes your editable data and a Word report of your work and findings. On Home, expand <strong>Open a saved project</strong> and select <strong>Choose project file</strong> to reopen the ZIP.</p><details data-chart-options="save-options"><summary>Other save options</summary><label class="tick"><input id="includeBotChat" type="checkbox" ${p.includeBotChat ? "checked" : ""}>Include full Data bot conversations</label><small>Chat is saved in this browser. Tick this box to include it in the downloaded project too.</small><div class="bar">${b("device", "Save on this device")}${b("settings", "Download settings only")}</div><small>A settings-only file requires matching datasets to be imported first.</small></details><div class="action-row step-actions">${b("download", "Download project with data", "primary")}</div>${readingDownloads(interview)}</section>`;
  const panelOptions = interview
    ? ""
    : figureExportControl(p, "panels") + figureExportControl(p, "layout");
  const exportFigure = `<section class="card save-task" aria-labelledby="export-figure-heading"><h2 id="export-figure-heading">Export a figure</h2><div class="export-main">${figureExportControl(p, "format", "figure-format")}</div><details data-chart-options="export-options"><summary>Export options</summary><div class="formgrid">${panelOptions}${figureExportControl(p, "preset")}</div><div class="action-row">${b("copyfig", "Copy figure")}${b("caption", "Help me caption this")}</div></details><div class="action-row step-actions">${b("downloadfigure", "Download figure", "primary")}${b("previewexport", "Preview figure")}</div></section>`;
  return `<div class="save-tasks">${saveProject}${exportFigure}</div>${savedFigures(p, interview)}`;
}
