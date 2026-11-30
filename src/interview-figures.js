// Old projects could keep an unsaved second interview figure off screen.
// Preserve that work as an independently editable figure.
import { isInterview } from "./interviews.js";

export function restoreInterviewFigures(project) {
  for (const dataset of project.datasets.filter(isInterview)) {
    const active = dataset.id === project.active;
    const working = active ? project : project.workingViews?.[dataset.id];
    if (!working || working.views.length !== 2) continue;
    const wasPair = active && project.figurePanels === "both";
    const [left, right] = working.views;
    const sameView = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    if (
      (wasPair || working.comparisonStarted !== false) &&
      !sameView(left, right)
    ) {
      const alreadySaved = project.savedVisuals.some(
        (s) => s.dataset === dataset.id && sameView(s.view, right),
      );
      if (!alreadySaved)
        project.savedVisuals.push({
          dataset: dataset.id,
          name: right.title || dataset.name + " · Second figure",
          view: structuredClone(right),
        });
    }
    working.comparisonStarted = false;
    if (wasPair) {
      project.figurePanels = "left";
      if (dataset.interviews) dataset.interviews.figureScreen = "studio";
    }
  }
}
