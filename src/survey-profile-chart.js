import {
  line,
  scaleLinear,
  symbol,
  symbolCircle,
  symbolDiamond,
  symbolSquare,
  symbolTriangle,
  symbolCross,
  symbolStar,
} from "d3";
import { seriesColour } from "./figure-styles.js";

const symbols = [
  symbolCircle,
  symbolDiamond,
  symbolSquare,
  symbolTriangle,
  symbolCross,
  symbolStar,
];
const dashes = [null, "7 3", "2 3", "9 3 2 3", "5 2", "2 2 5 2"];
const percentageFormat = new Intl.NumberFormat("en-GB", {
  maximumFractionDigits: 1,
});

// Keys are the original field/answer/group identities, also used by the
// evidence dialog. Edited labels and colours only affect their presentation.
export function profileLayout(a, order) {
  const { levels, ordered, groupSeries } = a.surveyProfile;
  const questions = order("questions", a.selectedLabels);
  const groups = a.groupLabel
    ? order(
        "subgroups",
        a.groupSizes.map((r) => r.group),
      )
    : [""];
  return {
    levels: ordered ? levels : order("labels", levels),
    groupSeries,
    panels: groupSeries ? questions : groups,
    series: groupSeries ? groups : questions,
  };
}
export function profileCells(records, groupSeries) {
  const cells = new Map();
  for (const [i, r] of records.entries()) {
    const [panel, series] = groupSeries
      ? [r.question, r.groupValue]
      : [r.groupValue, r.question];
    if (!cells.has(panel)) cells.set(panel, new Map());
    const seriesRows = cells.get(panel);
    if (!seriesRows.has(series)) seriesRows.set(series, new Map());
    seriesRows.get(series).set(r.label, { r, i });
  }
  return cells;
}

export function drawSurveyProfile({
  root,
  analysis,
  width,
  pos,
  margin,
  theme,
  scheme,
  named,
  order,
  field,
  wrapText,
  interactive,
  paper,
}) {
  const { levels, groupSeries, panels, series } = profileLayout(
    analysis,
    order,
  );
  const ordered = analysis.surveyProfile.ordered;
  const cells = profileCells(analysis.records, groupSeries);
  const layer = root.append("g").attr("data-survey-view", "profile");
  const size = theme.scale,
    ink = (i) => seriesColour(scheme.series, i);
  const text = (
    parent,
    s,
    x,
    y,
    fontsize = 12,
    weight = 400,
    anchor = "start",
  ) =>
    parent
      .append("text")
      .attr("x", x)
      .attr("y", y)
      .attr("text-anchor", anchor)
      .attr("font-weight", weight)
      .attr("font-size", fontsize * size)
      .text(s);
  function lines(
    parent,
    s,
    x,
    at,
    space,
    fs = 12,
    weight = 400,
    anchor = "start",
  ) {
    const parts = wrapText(s, space, fs * size, weight, theme.font);
    parts.forEach((value, i) =>
      text(parent, value, x, at + i * (fs + 4) * size, fs, weight, anchor),
    );
    return parts.length * (fs + 4) * size;
  }
  const glyph = (parent, i, x, y, area) =>
    parent
      .append("path")
      .attr("transform", `translate(${x},${y})`)
      .attr("d", symbol(symbols[i % symbols.length], area)())
      .attr("fill", ink(i))
      .attr("stroke", paper)
      .attr("stroke-width", 0.9);
  const seriesName = (s) => named(groupSeries ? "subgroups" : "questions", s);
  const panelName = (p) => named(groupSeries ? "questions" : "subgroups", p);
  const avail = width - 2 * margin;
  const plotLeft = margin + 37 * size,
    plotRight = width - margin;
  const stride = (plotRight - plotLeft) / levels.length;
  const x = (j) => plotLeft + (j + 0.5) * stride;
  // Offsetting marks within a category keeps identical percentages individually
  // clickable. Offset never alters the measured y coordinate.
  const dash = (i) => dashes[i % dashes.length];

  const desc = groupSeries
    ? "One series per group; one panel per question."
    : analysis.groupLabel
      ? "One series per question; one panel per group."
      : "One series per question.";
  pos += lines(
    layer,
    desc + " Compare the heights at the same answer option.",
    margin,
    pos,
    avail,
    13,
    550,
  );
  const seriesKey = (s) => String(series.indexOf(s) + 1);
  function drawLegend(choices) {
    for (const s of choices) {
      const i = series.indexOf(s);
      if (ordered)
        layer
          .append("line")
          .attr("x1", margin)
          .attr("x2", margin + 25)
          .attr("y1", pos - 4)
          .attr("y2", pos - 4)
          .attr("stroke", ink(i))
          .attr("stroke-width", 1.8)
          .attr("stroke-dasharray", dash(i));
      glyph(layer, i, margin + 12, pos - 4, 56 * size);
      pos += lines(
        layer,
        seriesKey(s) + ". " + seriesName(s),
        margin + 34,
        pos,
        avail - 34,
      );
    }
    pos += 12 * size;
  }
  const batches = [];
  for (let i = 0; i < series.length; i += 6)
    batches.push(series.slice(i, i + 6));
  if (batches.length === 1) drawLegend(series);
  const labelBlocks = levels.map((l) =>
    wrapText(named("labels", l), stride - 4, 11 * size, 400, theme.font),
  );
  const keyed = labelBlocks.some((ls) => ls.length > 4);
  const labels = keyed ? levels.map((_, i) => [String(i + 1)]) : labelBlocks;
  for (const panelKey of panels)
    for (const choices of batches) {
      const separation = Math.min(11 * size, (0.68 * stride) / choices.length);
      const dx = (seriesIndex) =>
        (choices.indexOf(series[seriesIndex]) - (choices.length - 1) / 2) *
        separation;
      const panel = layer.append("g").attr("data-profile-panel", panelKey);
      const lookup = cells.get(panelKey);
      if (panelKey)
        pos += lines(panel, panelName(panelKey), margin, pos, avail, 15, 650);
      if (batches.length > 1) drawLegend(choices);
      const totals = choices.map(
        (s) => lookup?.get(s)?.values().next().value?.r.den ?? 0,
      );
      const totalsNote =
        new Set(totals).size === 1
          ? totals[0] +
            " valid " +
            (totals[0] === 1 ? "answer" : "answers") +
            " per " +
            (groupSeries ? "group" : "question")
          : "Valid answers by " +
            (groupSeries ? "group" : "question") +
            " · " +
            choices
              .map((s, i) => seriesKey(s) + ": n = " + totals[i])
              .join("    ·    ");
      pos += lines(panel, totalsNote, margin, pos, avail, 11);
      pos += lines(
        panel,
        field("axisY", analysis.y) + " (%)",
        margin,
        pos,
        avail,
        11,
        550,
      );
      const top = pos + 6 * size,
        bottom = top + 145 * size,
        y = scaleLinear([0, 100], [bottom, top]);
      for (const tick of [0, 25, 50, 75, 100]) {
        panel
          .append("line")
          .attr("x1", plotLeft)
          .attr("x2", plotRight)
          .attr("y1", y(tick))
          .attr("y2", y(tick))
          .attr("stroke", tick ? "#d8dee3" : "#86919b")
          .attr("stroke-width", 0.8);
        text(
          panel,
          tick + "%",
          plotLeft - 4 * size,
          y(tick) + 3 * size,
          10,
          400,
          "end",
        );
      }
      const marks = [];
      for (const s of choices) {
        const i = series.indexOf(s);
        const values = levels.map((l) => lookup?.get(s)?.get(l));
        if (ordered && values.some((c) => c && !c.r.undefinedShare)) {
          const path = line()
            .defined((c) => c && !c.r.undefinedShare)
            .x((c, j) => x(j) + dx(i))
            .y((c) => y(c.r.value));
          panel
            .append("path")
            .attr("data-profile-line", s)
            .attr("d", path(values))
            .attr("fill", "none")
            .attr("stroke", ink(i))
            .attr("stroke-width", 1.7 * size)
            .attr("stroke-dasharray", dash(i));
        }
        values.forEach((cell, j) => {
          if (cell && !cell.r.undefinedShare) marks.push({ cell, i, j });
        });
      }
      for (const {
        cell: { r, i: rowIndex },
        i,
        j,
      } of marks) {
        const label = [
          named("questions", r.question),
          analysis.groupLabel ? named("subgroups", r.groupValue) : "",
          named("labels", r.label),
          percentageFormat.format(r.value) + "% (" + r.n + " of " + r.den + ")",
        ]
          .filter(Boolean)
          .join(" · ");
        const el = panel
          .append("g")
          .attr("data-pattern-row", rowIndex)
          .attr("data-field-id", r.fieldId)
          .attr("data-answer", r.label)
          .attr("data-group", r.groupValue)
          .attr("data-count", r.n)
          .attr("data-den", r.den)
          .attr("tabindex", interactive ? 0 : null)
          .attr("role", interactive ? "button" : null)
          .attr("cursor", interactive ? "pointer" : null)
          .attr("aria-label", interactive ? "Read evidence: " + label : null);
        el.append("title").text(label);
        el.append("rect")
          .attr("x", x(j) + dx(i) - separation / 2)
          .attr("width", separation)
          .attr("y", y(r.value) - 8 * size)
          .attr("height", 16 * size)
          .attr("fill", "transparent");
        glyph(
          el,
          i,
          x(j) + dx(i),
          y(r.value),
          Math.min(58 * size, separation * separation * 0.48),
        );
      }
      labels.forEach((parts, i) =>
        parts.forEach((label, j) =>
          text(
            panel,
            label,
            x(i),
            bottom + (16 + j * 14) * size,
            11,
            400,
            "middle",
          ),
        ),
      );
      pos =
        bottom + (21 + Math.max(...labels.map((ls) => ls.length)) * 14) * size;
      pos += lines(
        panel,
        field("axisX", analysis.x),
        margin,
        pos,
        avail,
        11,
        550,
      );
      const missing = choices.filter((s) => {
        const section = lookup?.get(s);
        return (
          !section || ![...section.values()].some((c) => !c.r.undefinedShare)
        );
      });
      if (missing.length)
        pos += lines(
          panel,
          "No valid answers for: " + missing.map(seriesName).join(" · "),
          margin,
          pos,
          avail,
          11,
        );
      pos += 14 * size;
    }
  if (keyed) {
    for (const [i, level] of levels.entries())
      pos += lines(
        layer,
        i + 1 + ". " + named("labels", level),
        margin,
        pos,
        avail,
      );
  }
  return pos + 4;
}
