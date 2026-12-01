import { line, scaleLinear } from "d3";
import { lineMarker } from "./line-appearance.js";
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
  wording,
  showPanel,
  analysis,
  width,
  pos,
  margin,
  theme,
  lineLook,
  named,
  order,
  field,
  wrapText,
  textSpace,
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
  const size = theme.scale;
  const looks = series.map(lineLook);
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
  function label(parent, name, x, y, fs = 12, weight = 400) {
    textSpace.reserve(name, x, fs, weight);
    text(parent, name, x, y, fs, weight);
    return (fs + 4) * size;
  }
  const glyph = (parent, i, x, y, area, isolated) =>
    lineMarker(parent, x, y, area, looks[i], paper, isolated);
  const seriesName = (s) => named(groupSeries ? "subgroups" : "questions", s);
  const panelName = (p) => named(groupSeries ? "questions" : "subgroups", p);
  const avail = width - 2 * margin;
  const plotLeft = margin + 37 * size,
    plotRight = width - margin;
  const stride = (plotRight - plotLeft) / levels.length;
  const x = (j) => plotLeft + (j + 0.5) * stride;
  const desc = groupSeries
    ? "One series per group; one panel per question."
    : analysis.groupLabel
      ? "One series per question; one panel per group."
      : "One series per question.";
  const intro = wording(
    "intro",
    "Explanation above the plot",
    desc + " Compare the heights at the same answer option.",
  );
  if (intro) pos += lines(layer, intro, margin, pos, avail, 13, 550);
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
          .attr("stroke", looks[i].colour)
          .attr("stroke-width", 1.8)
          .attr("stroke-dasharray", looks[i].dash);
      glyph(layer, i, margin + 12, pos - 4, 56 * size);
      pos += label(
        layer,
        seriesKey(s) + ". " + seriesName(s),
        margin + 34,
        pos,
      );
    }
    pos += 12 * size;
  }
  const batches = [];
  for (let i = 0; i < series.length; i += 6)
    batches.push(series.slice(i, i + 6));
  if (batches.length === 1) drawLegend(series);
  const labels = levels.map((l) => named("labels", l));
  const longest = textSpace.widest(labels, 11);
  const turnLabels = longest + 6 > stride;
  for (const panelKey of panels)
    for (const choices of batches) {
      const panelLabel = [
        panelKey && panelName(panelKey),
        batches.length > 1 && choices.map(seriesName).join(", "),
      ]
        .filter(Boolean)
        .join(" · ");
      if (!showPanel(panelLabel || analysis.title, pos)) continue;
      const separation = Math.min(11 * size, (0.68 * stride) / choices.length);
      // Separate overlapping click targets without moving their y values.
      const dx = (seriesIndex) =>
        (choices.indexOf(series[seriesIndex]) - (choices.length - 1) / 2) *
        separation;
      const panel = layer.append("g").attr("data-profile-panel", panelKey);
      const lookup = cells.get(panelKey);
      if (panelKey)
        pos += label(panel, panelName(panelKey), margin, pos, 15, 650);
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
      const panelKeyForNote = JSON.stringify([
        groupSeries,
        panelKey,
        [...choices].sort(),
      ]);
      const panelNameForNote = panelLabel || "all responses";
      const totalsText = wording(
        "totals:" + panelKeyForNote,
        "Answer totals · " + panelNameForNote,
        totalsNote,
        true,
      );
      if (totalsText) pos += lines(panel, totalsText, margin, pos, avail, 11);
      const yTitle = field("axisY", analysis.y);
      if (yTitle)
        pos += label(panel, yTitle, margin, pos, 11, 550);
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
            .attr("stroke", looks[i].colour)
            .attr("stroke-width", 1.7 * size)
            .attr("stroke-dasharray", looks[i].dash);
        }
        values.forEach((cell, j) => {
          if (!cell || cell.r.undefinedShare) return;
          const neighbours = [values[j - 1], values[j + 1]];
          const isolated = !neighbours.some((c) => c && !c.r.undefinedShare);
          marks.push({ cell, i, j, isolated });
        });
      }
      for (const {
        cell: { r, i: rowIndex },
        isolated,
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
          isolated,
        );
      }
      labels.forEach((name, i) => {
        const cy = bottom + 12 * size;
        const tick = text(
          panel,
          name,
          x(i),
          cy,
          11,
          400,
          turnLabels ? "end" : "middle",
        );
        if (turnLabels) tick.attr("transform", `rotate(-90 ${x(i)} ${cy})`);
      });
      pos = bottom + 32 * size + (turnLabels ? longest : 0);
      const xTitle = field("axisX", analysis.x);
      if (xTitle) pos += label(panel, xTitle, margin, pos, 11, 550);
      const missing = choices.filter((s) => {
        const section = lookup?.get(s);
        return (
          !section || ![...section.values()].some((c) => !c.r.undefinedShare)
        );
      });
      const missingText =
        missing.length &&
        wording(
          "missing:" + panelKeyForNote,
          "Missing answers · " + panelNameForNote,
          "No valid answers for: " + missing.map(seriesName).join(" · "),
          true,
        );
      if (missingText) pos += lines(panel, missingText, margin, pos, avail, 11);
      pos += 14 * size;
    }
  return pos + 4;
}
