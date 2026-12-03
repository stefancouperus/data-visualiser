import { chartPurpose } from "./chart-purpose.js";
import { hasCombinedAnswers, usesOriginalAnswers } from "./answer-option-groups.js";
import { esc } from "./chart.js";
import { chartChoices, chartHint } from "./screens.js";
import { surveyThumbnail } from "./survey-thumbnails.js";
import { button, icon } from "./ui.js";

export function figurePreviews(
  d,
  v,
  {
    scope = "",
    controls,
    controlsLabel,
    controlsOpen,
    galleryHint,
    finish,
    chartName,
    settings = "",
    evidence,
    adjusted = "",
    tail = "",
    readingHint,
  },
) {
  const options = chartChoices(d, v);
  if (!options.includes(v.chart)) options.push(v.chart);
  const purpose = chartPurpose(d, v);
  const combined = hasCombinedAnswers(d, v);
  if (combined) galleryHint = options.some((chart) => usesOriginalAnswers(d, v, chart))
    ? "Charts marked “Original scores” use the full numerical scale. Other charts use your combined answers."
    : "These charts use your combined answers.";
  const cards = options
    .map((chart) => {
      const name = chartName(chart, v);
      return button(
        "charttype",
        `<span class="preview-thumbnail" aria-hidden="true" data-thumbnail="${esc(chart)}">${icon(chart)}</span><span>${esc(name)}${combined && usesOriginalAnswers(d, v, chart) ? "<br><small>Original scores</small>" : ""}</span>`,
        "preview-choice",
        `data-i="0" data-chart="${esc(chart)}" data-chart-purpose="${esc(chartPurpose(d, v, chart)?.id || "evidence")}" aria-label="${esc(name)}" aria-pressed="${v.chart === chart}" title="${esc(chartHint(chart, d, v) || name)}"`,
      );
    })
    .join("");
  const explanation = purpose
    ? `<div class="chart-purpose-current" data-current-purpose="${esc(purpose.id)}"><strong>${esc(purpose.label)}</strong><span>${esc(purpose.question)}</span></div>`
    : "";
  return `<div class="survey-preview-workspace">${scope}
    <section class="plotcard survey-preview" data-panel="0">
      <details id="preview-controls" class="selection-editor" ${controlsOpen ? "open" : ""}><summary>${esc(controlsLabel)}</summary>${controls}</details>
      <div class="preview-gallery"><h2>Chart previews</h2>${options.length > 1 ? "<p>" + esc(galleryHint) + "</p>" : ""}<div class="preview-chart-list" data-preview-kind="${esc(d.kind)}" role="group" aria-label="Chart previews">${cards}</div></div>
      <div class="live-figure"><div class="figure-toolbar"><h2 id="figure-heading0" tabindex="-1">${esc(chartName(v.chart, v))}</h2>${button(finish, 'Fine-tune this figure <span aria-hidden="true">→</span>', "primary")}</div>
      ${explanation}${settings}<div class="figure-stage"><div class="graphic" id="graphic0"></div></div>
      <small>${esc(adjusted || readingHint || chartHint(v.chart, d, v))}</small><div id="modeldetails0"></div>
      <div class="figure-evidence action-row">${evidence}</div></div>
    </section>${tail}</div>`;
}

// Only share calculations whose records, denominator, ordering and notes agree.
// In particular, a joint-answer grid is not a table of the most common pairs,
// and a 100% stack can express a different measure from the selected bars.
function analysisKey(kind, v) {
  const { task, chart } = v;
  if (task === "model") return "model";
  if (kind === "text")
    return ["bars", "dots", "grid", "table", "stack"].includes(chart)
      ? "frequencies"
      : chart;
  if (chart === "line" || chart === "scatter") return "paired observations";
  if (
    ["bars", "dots", "small", "table"].includes(chart) ||
    (chart === "grid" && (task !== "patterns" || v.groupBy)) ||
    (chart === "stack" && task !== "patterns" && v.measure === "percent")
  )
    return "frequencies";
  return chart;
}

// Each render gets a fresh gallery. A filter, exclusion or new dataset can
// never pick up results from the previous selection.
export function galleryAnalyses(kind, view, summarise, selected) {
  const results = new Map();
  if (selected) results.set(analysisKey(kind, view), selected);
  return (alternative) => {
    const key = analysisKey(kind, alternative);
    if (!results.has(key)) results.set(key, summarise(alternative));
    return results.get(key);
  };
}

export function drawChartThumbnails(view, summarise, selected) {
  const slots = [...document.querySelectorAll("[data-thumbnail]")];
  if (!slots.length) return;
  const kind = slots[0].closest("[data-preview-kind]").dataset.previewKind;
  const analysisFor = galleryAnalyses(kind, view, summarise, selected);
  let index = 0;
  function next() {
    const slot = slots[index++];
    if (!slot?.isConnected) return;
    const alternative = { ...view, chart: slot.dataset.thumbnail };
    try {
      const { svg, note } = surveyThumbnail(
        analysisFor(alternative),
        alternative,
        kind,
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
  requestAnimationFrame(next);
}
