import { chartPurpose } from "./chart-purpose.js";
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
  const cards = options
    .map((chart) => {
      const name = chartName(chart, v);
      return button(
        "charttype",
        `<span class="preview-thumbnail" aria-hidden="true" data-thumbnail="${esc(chart)}">${icon(chart)}</span><span>${esc(name)}</span>`,
        "preview-choice",
        `data-i="0" data-chart="${esc(chart)}" data-chart-purpose="${esc(chartPurpose(d, v, chart)?.id || "evidence")}" aria-label="${esc(name)}" aria-pressed="${v.chart === chart}" title="${esc(chartHint(chart, d, v) || name)}"`,
      );
    })
    .join("");
  const explanation = purpose
    ? `<div class="chart-purpose-current" data-current-purpose="${esc(purpose.id)}"><strong>${esc(purpose.label)}</strong><span>${esc(purpose.question)}</span>${v.chart === "model" ? "<span data-model-uncertainty hidden>Vertical lines show 95% confidence intervals.</span>" : ""}</div>`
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

// Thumbnails use the same calculations as the large figure. Detached images
// keep evidence links and keyboard focus in the full-size preview.
export function drawChartThumbnails(view, summarise) {
  const slots = [...document.querySelectorAll("[data-thumbnail]")];
  // Bars, dots, tables and heatmaps of an interview selection all use the
  // same count records. Reuse that work for this gallery; a new selection
  // receives a fresh gallery and its own calculations.
  let interviewCounts;
  let index = 0;
  function next() {
    const slot = slots[index++];
    if (!slot?.isConnected) return;
    const alternative = { ...view, chart: slot.dataset.thumbnail };
    try {
      const kind = slot.closest("[data-preview-kind]").dataset.previewKind;
      const sharesCounts =
        kind === "text" &&
        ["bars", "dots", "grid", "stack", "table"].includes(alternative.chart);
      const analysis = sharesCounts
        ? (interviewCounts ??= summarise(alternative))
        : summarise(alternative);
      const { svg, note } = surveyThumbnail(analysis, alternative, kind);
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
