import { kinds } from "./analysis.js";
import { chartPurpose, chartUnitOptions } from "./chart-purpose.js";
import { esc } from "./chart.js";
import { surveyThumbnail } from "./survey-thumbnails.js";
import { canSpotSurveyPatterns } from "./survey-insights.js";
import { isSingleAnswerField, optionLevels } from "./survey-answers.js";
import { patternChoices, groupChoices } from "./patterns.js";
import {
  adaptChart,
  chartChoices,
  chartHint,
  selectionControls,
} from "./screens.js";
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
  const options = chartChoices(d, v);
  if (!options.includes(v.chart)) options.push(v.chart);
  const purpose = chartPurpose(d, v);
  const kindsOfQuestions = patternChoices(d);
  const groupShortcut =
    v.task !== "patterns" &&
    kindsOfQuestions.length &&
    groupChoices(d).some(
      ([id]) => kindsOfQuestions.length > 1 || kindsOfQuestions[0][0] !== id,
    );
  return (
    '<div class="survey-preview-workspace"><div class="survey-scope-summary preview-scope">' +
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
    " in your selection</span></div>" +
    '<section class="plotcard survey-preview" data-panel="0"><details id="preview-controls" class="selection-editor" ' +
    (controlsOpen ? "open" : "") +
    "><summary>Questions for this preview</summary>" +
    selectionControls(d, draft || v, 0, !!draft, !draft) +
    (groupShortcut
      ? b("surveycompare", "Compare questions by group", "plain", 'data-i="0"')
      : "") +
    '</details><div class="preview-gallery"><h2>Chart previews</h2>' +
    (options.length > 1
      ? "<p>Choose a chart to see these answers in a different way.</p>"
      : "") +
    '<div class="preview-chart-list" role="group" aria-label="Chart previews">' +
    options
      .map((chart) => {
        const name = chartName(chart, v);
        return b(
          "charttype",
          '<span class="preview-thumbnail" aria-hidden="true" data-thumbnail="' +
            esc(chart) +
            '">' +
            icon(chart) +
            "</span><span>" +
            esc(name) +
            "</span>",
          "preview-choice",
          'data-i="0" data-chart="' +
            esc(chart) +
            '" data-chart-purpose="' +
            esc(chartPurpose(d, v, chart)?.id || "evidence") +
            '" aria-label="' +
            esc(name) +
            '" aria-pressed="' +
            (v.chart === chart) +
            '" title="' +
            esc(chartHint(chart, d, v) || name) +
            '"',
        );
      })
      .join("") +
    '</div></div><div class="live-figure"><div class="figure-toolbar"><h2 id="figure-heading0" tabindex="-1">' +
    esc(chartName(v.chart, v)) +
    "</h2>" +
    b(
      "finish-survey-figure",
      'Fine-tune this figure <span aria-hidden="true">→</span>',
      "primary",
    ) +
    "</div>" +
    (purpose
      ? '<div class="chart-purpose-current" data-current-purpose="' +
        esc(purpose.id) +
        '"><strong>' +
        esc(purpose.label) +
        "</strong><span>" +
        esc(purpose.question) +
        "</span>" +
        (v.chart === "model"
          ? "<span data-model-uncertainty hidden>Vertical lines show 95% confidence intervals.</span>"
          : "") +
        "</div>"
      : "") +
    readingControls(d, v, draft) +
    '<div class="figure-stage"><div class="graphic" id="graphic0"></div></div>' +
    "<small>" +
    esc(adjusted || chartHint(v.chart, d, v)) +
    '</small><div id="modeldetails0"></div>' +
    '<div class="figure-evidence action-row">' +
    (canSpotSurveyPatterns(d, v)
      ? b("botpatterns", icon("bot") + " Spot patterns", "", "data-i=0")
      : "") +
    b("describechart", icon("bot") + " Ask about this visual", "", "data-i=0") +
    b("answers", "Read underlying responses", "", "data-i=0") +
    "</div></div></section>" +
    openRoute +
    "</div>"
  );
}

// Thumbnails use the same calculations as the large figure. Detached images
// keep evidence links and keyboard focus in the full-size preview.
export function drawChartThumbnails(view, summarise) {
  const slots = [...document.querySelectorAll("[data-thumbnail]")];
  let index = 0;
  function next() {
    const slot = slots[index++];
    if (!slot?.isConnected) return;
    const alternative = { ...view, chart: slot.dataset.thumbnail };
    try {
      const { svg, note } = surveyThumbnail(
        summarise(alternative),
        alternative,
      );
      const image = document.createElement("img");
      image.alt = "";
      image.src =
        "data:image/svg+xml;charset=utf-8," +
        encodeURIComponent(new XMLSerializer().serializeToString(svg));
      slot.replaceChildren(image);
      if (note) {
        const limit = document.createElement("small");
        limit.className = "thumbnail-limit";
        limit.textContent = note;
        slot.append(limit);
        slot.closest("button").setAttribute("aria-description", note);
      }
    } catch {
      slot.textContent = "Preview unavailable";
    }
    if (index < slots.length) requestAnimationFrame(next);
  }
  if (slots.length) requestAnimationFrame(next);
}
