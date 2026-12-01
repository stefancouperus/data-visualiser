import { opts } from "./ui.js";

const controls = {
  format: [
    "Image format",
    [
      ["png", "PNG image"],
      ["svg", "SVG vector image"],
    ],
  ],
  panels: [
    "Panels",
    [
      ["both", "Both views"],
      ["left", "Left view"],
      ["right", "Right view"],
    ],
  ],
  layout: [
    "Arrangement",
    [
      ["horizontal", "Side by side"],
      ["vertical", "Stacked"],
    ],
  ],
  preset: [
    "Figure size",
    [
      ["700", "Standard width"],
      ["940", "Wide"],
    ],
  ],
};

export function figureExportControl(project, key, id = key) {
  const [label, choices] = controls[key];
  const saved = project.figureExport;
  let value = saved?.[key];
  if (key === "panels") {
    const context = project.figurePanels === "both" ? "both" : "left";
    value =
      value?.dataset === project.active && value?.workspace === context
        ? value.selection
        : context;
  }
  if (!choices.some(([choice]) => choice === value)) value = choices[0][0];
  return `<label>${label}<select id="${id}" data-figure-export="${key}">${opts(choices, value)}</select></label>`;
}

export function setFigureExportControl(project, key, value) {
  if (
    !Object.hasOwn(controls, key) ||
    !controls[key][1].some(([choice]) => choice === value)
  )
    return;
  project.figureExport = {
    ...project.figureExport,
    [key]:
      key === "panels"
        ? {
            dataset: project.active,
            workspace: project.figurePanels === "both" ? "both" : "left",
            selection: value,
          }
        : value,
  };
}
