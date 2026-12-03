import { kinds } from "./analysis.js";
import { chartUnitOptions } from "./chart-purpose.js";
import { esc } from "./chart.js";
import { figurePreviews } from "./figure-previews.js";
import { answerGroupControl } from "./answer-option-groups-ui.js";
export { drawChartThumbnails } from "./figure-previews.js";
import { canSpotSurveyPatterns } from "./survey-insights.js";
import { isSingleAnswerField, optionLevels } from "./survey-answers.js";
import { patternChoices, groupChoices } from "./patterns.js";
import { adaptChart, selectionControls } from "./screens.js";
import { button as b, icon, select } from "./ui.js";

function chartName(chart, v) {
  if (
    v.task === "patterns" &&
    v.patternMode === "separate" &&
    v.groupBy &&
    chart === "stack"
  )
    return v.percentBase === "answer" ? "Group mix" : "Answer mix";
  return kinds[chart] || chart;
}

function readingControls(d, v, draft) {
  const fields = d.fields.filter(
    (f) =>
      f.type !== "metadata" && !f.roles?.includes("open") && f.levels.length,
  );
  const choices = fields.map((f) => [f.id, f.label]);
  const activeFilter = fields.find((f) => f.id === v.filter);
  const unit = chartUnitOptions(d, v);
  const filter = select(
    "filter",
    "Keep a subset",
    [["", "All records"], ...choices],
    v.filter || "",
  );
  const units = unit
    ? '<div class="chart-units" role="group" aria-label="Show counts or percentages">' +
      unit.choices
        .map(([value, name]) =>
          b(
            "chartmeasure",
            esc(name),
            "",
            'data-i="0" data-unit="' +
              esc(value) +
              '" aria-pressed="' +
              (unit.selected === value) +
              '"',
          ),
        )
        .join("") +
      "</div>"
    : "";
  const measure =
    !unit &&
    ["two", "group", "one"].includes(v.task) &&
    ["bars", "dots", "grid", "small", "table", "hist"].includes(v.chart)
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
      : "";
  const colour = ["scatter", "line"].includes(v.chart)
    ? select(
        "z",
        "Colour by",
        [
          ["", "One series"],
          ...fields
            .filter(
              (f) => f.id !== v.x && f.id !== v.y && isSingleAnswerField(f),
            )
            .map((f) => [f.id, f.label]),
        ],
        v.z || "",
      )
    : "";
  const find =
    v.chart === "excerpts"
      ? '<label>Find text<input data-key="query" value="' +
        esc(v.query || "") +
        '"></label>'
      : "";
  return (
    units +
    '<details class="preview-filters" data-chart-options="preview-filters"><summary>Filters and chart options</summary><div class="formgrid">' +
    filter +
    (activeFilter
      ? select("value", "Keep this value", optionLevels(activeFilter), v.value)
      : "") +
    measure +
    colour +
    find +
    '</div><label class="tick"><input type="checkbox" data-stage-selection="0" ' +
    (draft ? "" : "checked") +
    ">Update the visual as I select</label></details>"
  );
}

export function surveyPreviews(
  d,
  v,
  openRoute = "",
  draft,
  controlsOpen = true,
) {
  const adjusted = adaptChart(d, v);
  const kindsOfQuestions = patternChoices(d, v);
  const groupShortcut =
    v.task !== "patterns" &&
    kindsOfQuestions.length &&
    groupChoices(d, [], v).some(
      ([id]) => kindsOfQuestions.length > 1 || kindsOfQuestions[0][0] !== id,
    );
  return figurePreviews(d, v, {
    controlsOpen,
    adjusted,
    chartName,
    galleryHint: "Choose a chart to see these answers in a different way.",
    controlsLabel: "Questions for this preview",
    finish: "finish-survey-figure",
    tail: openRoute,
    scope:
      '<div class="survey-scope-summary preview-scope">' +
      b(
        "choose-survey-fields",
        icon("check") + " Change questions",
        "",
        'title="Return to your full list of survey questions and their roles"',
      ) +
      "<span><strong>" +
      d.fields.length +
      "</strong> " +
      (d.fields.length === 1 ? "question" : "questions") +
      " in your selection</span></div>",
    controls:
      selectionControls(d, draft || v, 0, !!draft, !draft) +
      (groupShortcut
        ? b(
            "surveycompare",
            "Compare questions by group",
            "plain",
            'data-i="0"',
          )
        : ""),
    settings: readingControls(d, v, draft) + answerGroupControl(d, v),
    ...(v.chart === "profile" && {
      readingHint:
        "Each percentage uses that question’s valid answers. Select a point to read the responses behind it.",
    }),
    evidence:
      (canSpotSurveyPatterns(d, v)
        ? b("botpatterns", icon("bot") + " Spot patterns", "", "data-i=0")
        : "") +
      b(
        "describechart",
        icon("bot") + " Ask about this visual",
        "",
        "data-i=0",
      ) +
      b("answers", "Read underlying responses", "", "data-i=0") +
      (v.chart === "profile"
        ? b(
            "same-respondent-answers",
            "See answers from the same people",
            "plain",
            "data-i=0",
          )
        : ""),
  });
}
