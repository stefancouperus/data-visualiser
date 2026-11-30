import { includedInterview } from "./coding-passages.js";
import { mapSources } from "./interview-maps.js";
import { esc } from "./chart.js";
import { kinds } from "./analysis.js";
import { canSpotInterviewPatterns } from "./interviews.js";
import { figurePreviews } from "./figure-previews.js";
import { patternChoices, selectionLimit } from "./patterns.js";
import {
  adaptChart,
  chartHint,
  selectionControls,
  themeUnitSelector,
} from "./screens.js";
import { button, get, icon, input, modal, opts, select } from "./ui.js";

function interviewSettings(d, v, draft) {
  const metadata = [
    ...new Set(Object.values(d.metadata || {}).flatMap(Object.keys)),
  ];
  const values =
    v.filter === "source"
      ? d.sources
      : [
          ...new Set(
            d.sources.map((source) => d.metadata?.[source]?.[v.filter]),
          ),
        ].filter(
          (value) => value !== undefined && value !== null && value !== "",
        );
  const filter = select(
    "filter",
    "Keep a subset",
    [
      ["", "All interviews"],
      ["source", "Interview"],
      ...metadata.map((key) => [key, key]),
    ],
    v.filter,
  );
  const words =
    v.task === "words"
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
      : "";
  const measure =
    ["one", "two"].includes(v.task) && v.chart !== "excerpts"
      ? select(
          "measure",
          "Count",
          [
            ["passages", "Passages"],
            ["sources", "Interviews"],
          ],
          v.measure,
        )
      : "";
  return `<details class="preview-filters" data-chart-options="preview-filters"><summary>Chart settings</summary><div class="formgrid">${filter}${v.filter ? select("value", "Keep this value", values, v.value) : ""}${measure}${words}${v.chart === "excerpts" ? input("query", "Find text", v.query) : ""}</div>
    <label class="tick"><input type="checkbox" data-stage-selection="0" ${draft ? "" : "checked"}>Update the visual as I select</label></details>`;
}

export function interviewPreviews(d, v, { draft, controlsOpen = true } = {}) {
  const adjusted = adaptChart(d, v);
  const active = draft || v;
  const byTheme = v.task === "patterns" && v.patternMode === "sources";
  const labelCount = patternChoices(d).length;
  const compareEntry =
    active.task !== "patterns" && labelCount
      ? button(
          "themecompare",
          icon("grid") + " Compare themes",
          "plain",
          'data-i="0"',
        )
      : "";
  const units = byTheme && !draft ? themeUnitSelector(d, v, true) : "";
  const chartName = (chart) =>
    chart === "stack" && byTheme ? "Theme sources" : kinds[chart] || chart;
  let readingHint = chartHint(v.chart, d, v);
  if (v.task === "words")
    readingHint = "Select a word to see where it was used in the transcript.";
  else if (v.task === "patterns" && v.items?.length)
    readingHint +=
      " Select a mark or table row to read the passages behind it.";

  return figurePreviews(d, v, {
    controlsOpen,
    adjusted,
    chartName,
    readingHint,
    scope: `<div class="survey-scope-summary preview-scope">${button("nav", "Review coding", "", 'data-i="1"')}<span>${d.sources.length} ${d.sources.length === 1 ? "interview" : "interviews"} · ${labelCount} ${labelCount === 1 ? "theme" : "themes"} in this project</span></div>`,
    controlsLabel: "Themes for this preview",
    galleryHint: "Choose a view of the passages coded in your interviews.",
    finish: "finish-interview-figure",
    controls: selectionControls(d, active, 0, !!draft, !draft) + compareEntry,
    settings:
      (units ? '<div class="chart-units">' + units + "</div>" : "") +
      interviewSettings(d, v, draft),
    evidence:
      (canSpotInterviewPatterns(d, v)
        ? button(
            "botpatterns",
            icon("bot") + " Spot patterns",
            "",
            'data-i="0"',
          )
        : "") +
      button(
        "describechart",
        icon("bot") + " Ask about this visual",
        "",
        'data-i="0"',
      ) +
      button("passages", "Read and code passages", "", 'data-i="0"'),
  });
}

// Keep existing choices and ask only for choices the figure still needs.
export function chooseInterviewMap(d, view, chart, apply) {
  const labels = new Set(patternChoices(d).map(([id]) => id));
  const selected =
    view.task === "patterns"
      ? view.items || []
      : view.task === "two"
        ? [view.x, view.y]
        : view.task === "one" || view.task === "words"
          ? [view.x]
          : [];
  const items = [
    ...new Set(selected.filter((label) => labels.has(label))),
  ].slice(0, selectionLimit);
  const sources = mapSources(includedInterview(d), view);
  const min = chart === "overlap" ? 2 : 1;
  const title = kinds[chart];
  if (!sources.length) {
    modal(
      title,
      "<p>The current filter includes no interviews. Change the filter under Chart settings and try again.</p>",
    );
    return;
  }
  const askLabels = items.length < min;
  const askSource = chart === "sequence" && sources.length > 1;
  const submit = (themes, source) =>
    apply({
      task: "patterns",
      patternMode: "passages",
      groupBy: "",
      chart,
      items: themes,
      ...(source ? { filter: "source", value: source } : {}),
    });
  if (!askLabels && !askSource) return submit(items);
  const picker = askLabels
    ? `<fieldset class="pick-items"><legend>${min === 1 ? "Choose at least one label" : "Choose at least two labels"}</legend><small>Choose up to ${selectionLimit}.</small><div class="item-list">${[...labels].map((label) => `<label class="tick"><input type="checkbox" name="map-theme" value="${esc(label)}" ${items.includes(label) ? "checked" : ""}>${esc(label)}</label>`).join("")}</div></fieldset>`
    : "";
  const sourcePicker = askSource
    ? `<label>Which interview do you want to follow?<select id="map-source" required><option value="" disabled selected>Choose an interview</option>${opts(sources)}</select></label>`
    : "";
  modal(
    title,
    sourcePicker + picker,
    () => {
      const themes = askLabels
        ? [
            ...get("modalform").querySelectorAll("[name=map-theme]:checked"),
          ].map((input) => input.value)
        : items;
      if (themes.length < min || themes.length > selectionLimit)
        throw Error(
          "Choose between " + min + " and " + selectionLimit + " labels.",
        );
      submit(themes, askSource ? get("map-source").value : "");
    },
    "Show preview",
  );
}
