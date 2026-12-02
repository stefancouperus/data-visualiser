import { displayedSavedFigure } from "./saved-figure-navigation.js";
import { esc } from "./chart.js";
import { figureStyles, paletteFor, styleFor } from "./figure-styles.js";
import { canSpotSurveyPatterns } from "./survey-insights.js";
import { isInterview, canSpotInterviewPatterns } from "./interviews.js";
import { button, icon } from "./ui.js";
import { figureExportControl } from "./figure-export-controls.js";
import { answerGroupControl } from "./answer-option-groups-ui.js";

// draw() fills the same chart and evidence targets used by Explore, so the
// finished figure, its downloads and the underlying answers use the same view.
export function figureStudio(project, i, dataset) {
  const view = project.views[i];
  const named = displayedSavedFigure(project, false);
  const panel = `data-i="${i}"`;
  const interview = isInterview(dataset);
  const patterns =
    canSpotInterviewPatterns(dataset, view) ||
    canSpotSurveyPatterns(dataset, view);
  const style = styleFor(view.style);
  const palette = paletteFor(style, view.palette);
  const swatch = `<span class="studio-swatch" aria-hidden="true">${palette.series
    .slice(0, 3)
    .map((colour) => `<i style="background:${colour}"></i>`)
    .join("")}</span>`;
  const tool = (action, label, detail, symbol) => {
    const id = `studio-${action}-${i}`;
    return button(
      action,
      `${symbol}<span><strong id="${id}">${label}</strong><small id="${id}-detail">${esc(detail)}</small></span>`,
      "studio-tool",
      `${panel} aria-labelledby="${id}" aria-describedby="${id}-detail"`,
    );
  };
  return `<div class="studio-navigation action-row">${button(interview ? "interview-back-previews" : "survey-back-previews", '<span aria-hidden="true">← </span>Back to previews', "", panel)}${interview ? button("change-interview-themes", "Change themes", "", panel) : button("choose-survey-fields", "Change questions", "", panel)}</div>
    ${named ? '<p class="caption">Editing <strong>' + esc(named.name) + "</strong>. Changes you apply here are saved to this visual.</p>" : ""}
    <section class="survey-figure-studio plotcard" data-panel="${i}" aria-label="Figure editor">
      <div class="studio-tools" role="group" aria-label="Figure appearance">
        ${tool("editfigure", "Edit visual", "Title, notes, labels and order", icon("edit"))}
        ${tool("figurestyle", "Style and colours", figureStyles[style].label + " · " + palette.label, swatch)}
      </div>
      ${interview ? "" : answerGroupControl(dataset, view, i)}
      <div class="figure-stage"><div class="graphic" id="graphic${i}"></div></div>
      <div id="modeldetails${i}"></div>
      <div class="studio-evidence">
        <details data-chart-options="studio-evidence-${i}"><summary>Check the evidence</summary><div class="figure-evidence action-row">
          ${interview ? button("passages", "Read and code passages", "", panel) : button("answers", "Read underlying responses", "", panel)}
          ${button("describechart", icon("bot") + " Ask about this visual", "", panel)}
          ${patterns ? button("botpatterns", "Spot patterns", "", panel) : ""}
        </div></details>
        ${interview ? "" : button("compare", icon("compare") + " Compare two views", "plain", panel)}
      </div>
      <div class="studio-output">
        ${button("savevisual", icon("save") + " Save visual", "primary", panel + ' title="Save an editable copy in this project"')}
        <div class="studio-download">${figureExportControl(project, "format", "studio-format-" + i)}
          ${button("studio-export", "Download figure", "", panel)}
        </div>
      </div>
    </section>`;
}
