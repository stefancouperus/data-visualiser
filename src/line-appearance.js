import {
  symbol,
  symbolCircle,
  symbolCross,
  symbolDiamond,
  symbolSquare,
  symbolStar,
  symbolTriangle,
} from "d3";
import { seriesColour } from "./figure-styles.js";

const dashes = {
  solid: null,
  dashed: "7 4",
  dotted: "2 4",
  dashdot: "8 3 2 3",
};
const shapes = {
  circle: symbolCircle,
  square: symbolSquare,
  diamond: symbolDiamond,
  triangle: symbolTriangle,
  cross: symbolCross,
  star: symbolStar,
};
const variedShapes = [
  "circle",
  "diamond",
  "square",
  "triangle",
  "cross",
  "star",
];
const variedDashes = [null, "7 3", "2 3", "9 3 2 3", "5 2", "2 2 5 2"];

export const linePatterns = [
  ["solid", "Solid"],
  ["dashed", "Dashed"],
  ["dotted", "Dotted"],
  ["dashdot", "Dash–dot"],
  ["vary", "Vary by line"],
];
export const lineSymbols = [
  ["style", "Style default"],
  ["circle", "Circle"],
  ["square", "Square"],
  ["diamond", "Diamond"],
  ["triangle", "Triangle"],
  ["cross", "Cross"],
  ["star", "Star"],
  ["none", "No symbol"],
  ["vary", "Vary by line"],
];

export function defaultLineAppearance() {
  return { colour: "palette", pattern: "solid", symbol: "style" };
}

export function lineOverrides(settings) {
  const values = Array.isArray(settings?.overrides) ? settings.overrides : [];
  return new Map(
    values
      .filter((r) => typeof r?.key === "string")
      .map((r) => [r.key, { ...r }]),
  );
}

export function lineSeries(analysis, view) {
  let dimension, values, category;
  if (analysis.surveyProfile) {
    if (analysis.surveyProfile.groupSeries) {
      dimension = "subgroups";
      values = analysis.groupSizes.map((g) => g.group);
      category = view.groupBy;
    } else {
      const fieldIds = new Map(
        analysis.records.map((r) => [r.question, r.fieldId]),
      );
      return analysis.selectedLabels.map((value) => ({
        value,
        dimension: "questions",
        key: JSON.stringify(["question", fieldIds.get(value) ?? value]),
      }));
    }
  } else if (view.chart === "cumulative") {
    dimension = "groups";
    values = analysis.records.map((r) => r.group);
    category = view.y;
  } else if (view.chart === "line") {
    dimension = "series";
    values = analysis.points.map((p) => p.g);
    category = view.z;
  } else return [];
  return [...new Set(values)].map((value) => ({
    value,
    dimension,
    key: JSON.stringify([dimension, category ?? "", value]),
  }));
}

export function lineEncoding(analysis, view, palette, usualColour) {
  const identities = new Map(
    lineSeries(analysis, view).map((s) => [s.value, s.key]),
  );
  const choices = view.lineAppearance || {};
  const overrides = lineOverrides(choices);
  return (value, index) => {
    const custom = overrides.get(identities.get(value)) || {};
    const pattern = custom.pattern || choices.pattern || "legacy";
    const symbolChoice = custom.symbol || choices.symbol || "legacy";
    const colourIndex =
      Number.isInteger(custom.colour) && palette[custom.colour]
        ? custom.colour
        : choices.colour === "one"
          ? 0
          : null;
    const colour =
      colourIndex != null
        ? palette[colourIndex]
        : usualColour
          ? usualColour(index, value)
          : seriesColour(palette, index);
    let dash = Object.hasOwn(dashes, pattern) ? dashes[pattern] : null;
    if (pattern === "vary" || (pattern === "legacy" && analysis.surveyProfile))
      dash = variedDashes[index % variedDashes.length];
    else if (
      pattern === "legacy" &&
      view.chart === "line" &&
      view.style === "report" &&
      index % 2
    )
      dash = "5 3";

    let marker = symbolChoice;
    if (marker === "vary" || (marker === "legacy" && analysis.surveyProfile))
      marker = variedShapes[index % variedShapes.length];
    else if (!Object.hasOwn(shapes, marker) && marker !== "none")
      marker =
        view.chart === "cumulative"
          ? "none"
          : view.style === "report"
            ? "openSquare"
            : view.style === "policy"
              ? "ring"
              : view.style === "presentation"
                ? "diamond"
                : "circle";
    if (
      marker === "none" &&
      analysis.surveyProfile &&
      !analysis.surveyProfile.ordered
    )
      marker = "circle";
    return { colour, dash, marker };
  };
}

export function lineMarker(
  parent,
  x,
  y,
  area,
  { marker, colour },
  paper,
  isolated = false,
) {
  if (marker === "none") {
    if (!isolated) return null;
    marker = "circle";
  }
  const hollow = marker === "openSquare" || marker === "ring";
  const shape =
    marker === "openSquare" ? symbolSquare : shapes[marker] || symbolCircle;
  return parent
    .append("path")
    .attr("data-line-symbol", marker)
    .attr("transform", `translate(${x},${y})`)
    .attr("d", symbol(shape, area)())
    .attr("fill", hollow ? paper : colour)
    .attr("stroke", hollow ? colour : paper)
    .attr("stroke-width", hollow ? 1.5 : 0.6);
}
