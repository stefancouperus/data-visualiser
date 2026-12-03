import { lineEncoding, lineMarker } from "./line-appearance.js";
import { drawSurveyProfile } from "./survey-profile-chart.js";
import { drawInterviewMap } from "./interview-map-chart.js";
import {
  figureStyles,
  styleFor,
  highlightChoices,
  categoryInk,
  paletteFor,
  paperFor,
} from "./figure-styles.js";
import {
  figureGroupingNote,
  figureNote,
  figurePresentation,
  selectedPanelsNote,
} from "./figure-edits.js";
import { figureLabels } from "./figure-label-layout.js";
import * as d3 from "d3";
import { drawWordTable } from "./word-table.js";
import { drawGap } from "./survey-gap.js";
import { drawBoxPlot } from "./box-plot.js";
import { drawCumulative } from "./survey-cumulative.js";
import { numericAxis } from "./numeric-axis.js";
import {
  dateAxis,
  dateLabel,
  isUtcMidnight,
  pointScale,
} from "./point-axis.js";
import { drawSurveyDistribution } from "./survey-distribution.js";
import {
  drawThemeComparison,
  themeTextWrapper,
} from "./theme-comparison-chart.js";
export const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const num = (v) => d3.format("~g")(Number(v.toPrecision(4)));
// Draw every quantity from the same baseline to the same endpoint in every style.
function horizontalMark(root, style, x, y, length, height, colour, paper) {
  if (!(length > 0)) return;
  const capped = style === "policy";
  const h = capped ? Math.max(2, height * 0.27) : height;
  const outline = style === "report" ? Math.min(1.6, length / 2) : 0;
  root
    .append("rect")
    .attr("class", "bar-mark")
    .attr("x", x + outline / 2)
    .attr("y", y - h / 2 + outline / 2)
    .attr("width", length - outline)
    .attr("height", h - outline)
    .attr("rx", Math.min(figureStyles[style].radius, h / 2, length / 2))
    .attr("fill", outline ? d3.interpolateRgb(paper, colour)(0.15) : colour)
    .attr("stroke", outline ? colour : "none")
    .attr("stroke-width", outline);
  if (capped) {
    const cap = Math.min(length, 3);
    root
      .append("line")
      .attr("x1", x + length - cap / 2)
      .attr("x2", x + length - cap / 2)
      .attr("y1", y - height / 2)
      .attr("y2", y + height / 2)
      .attr("stroke", colour)
      .attr("stroke-width", cap);
  }
}
function pointMark(root, style, x, y, r, colour, paper) {
  if (style === "report")
    return root
      .append("rect")
      .attr("x", x - r * 0.83)
      .attr("y", y - r * 0.83)
      .attr("width", r * 1.66)
      .attr("height", r * 1.66)
      .attr("fill", paper)
      .attr("stroke", colour)
      .attr("stroke-width", 1.8);
  if (style === "presentation")
    return root
      .append("path")
      .attr(
        "d",
        `M${x} ${y - r * 1.25}l${r * 1.25} ${r * 1.25}l${-r * 1.25} ${r * 1.25}l${-r * 1.25} ${-r * 1.25}Z`,
      )
      .attr("fill", colour);
  return root
    .append("circle")
    .attr("cx", x)
    .attr("cy", y)
    .attr("r", r)
    .attr("fill", style === "policy" ? paper : colour)
    .attr("stroke", style === "policy" ? colour : "none")
    .attr("stroke-width", 2.2);
}
function readableText(fill) {
  const c = d3.rgb(fill);
  const [r, g, b] = [c.r, c.g, c.b].map((channel) => {
    const n = channel / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#000000" : "#ffffff";
}
export function styleSample(style, palette) {
  const svg = d3
    .create("svg")
    .attr("viewBox", "0 0 100 36")
    .attr("aria-hidden", "true");
  const scheme = paletteFor(style, palette),
    paper = paperFor(style, palette === "grey");
  svg.append("rect").attr("width", 100).attr("height", 36).attr("fill", paper);
  [66, 44, 55].forEach((n, i) =>
    horizontalMark(svg, style, 4, 7 + i * 11, n, 7, scheme.series[i], paper),
  );
  pointMark(svg, style, 85, 18, 5, scheme.series[0], paper);
  return svg.node();
}
export function figure(
  a,
  v,
  { width = 700, interactive = false, sections, collectNote } = {},
) {
  const showPanel = sections?.show ?? (() => true);
  const { edits, records, named, field, order } = figurePresentation(a, v);
  const sampleBasis = JSON.stringify([
    v.filter,
    v.value,
    v.query,
    a.unit,
    a.note,
  ]);
  const wording = (key, label, original, sampleSpecific = false) => {
    const basis = sampleSpecific ? sampleBasis : undefined;
    const value = figureNote(edits, key, original, basis);
    collectNote?.({ key, label, original, value, basis });
    return value;
  };
  const title = field("title", a.title);
  const groupedEvidence =
    interactive && a.answerGroupings?.length && v.task !== "patterns" &&
    !["box", "cumulative"].includes(v.chart);
  const inspectable =
    interactive &&
    (v.task === "patterns" ||
      v.task === "words" ||
      groupedEvidence ||
      ["grid", "density", "presence"].includes(v.chart));
  const style = styleFor(v.style),
    theme = figureStyles[style],
    mono = v.palette === "grey";
  const scheme = paletteFor(style, v.palette),
    accent = scheme.series[0],
    paper = paperFor(style, mono);
  const highlighted =
    style === "policy" &&
    v.highlight &&
    highlightChoices(a, v).includes(v.highlight)
      ? v.highlight
      : null;
  const root = d3
    .create("svg")
    .attr("xmlns", "http://www.w3.org/2000/svg")
    .attr("role", inspectable ? "group" : "img")
    .attr("aria-label", title || a.title)
    .attr("font-family", theme.font)
    .attr("data-style", style)
    .attr("font-size", 14)
    .attr("fill", mono || style === "report" ? "#252525" : "#253346");
  const textSpace = figureLabels(root, theme);
  const w = width,
    margin = 22,
    palette = scheme.series;
  let pos = Math.max(27, theme.title + 8);
  function rule(y, x2, colour, weight) {
    root
      .append("line")
      .attr("x1", margin)
      .attr("x2", x2)
      .attr("y1", y)
      .attr("y2", y)
      .attr("stroke", colour)
      .attr("stroke-width", weight);
  }
  if (style === "policy" || style === "presentation") pos += 8;
  if (style === "report") {
    rule(8, w - margin, accent, 1.3);
    rule(11, w - margin, accent, 0.6);
    pos += 8;
  }
  const header = ["presentation", "policy"].includes(style)
    ? root
        .append("rect")
        .attr("width", "100%")
        .attr(
          "fill",
          style === "presentation"
            ? d3.interpolateRgb(mono ? "#171717" : "#15161f", accent)(0.21)
            : d3.interpolateRgb(paper, accent)(0.12),
        )
    : null;
  function line(t, x = margin, y = pos, size = 14, bold = false, anchor = "start") {
    textSpace.reserve(t, x, size, bold ? 650 : 400, anchor);
    return root
      .append("text")
      .attr("x", x)
      .attr("y", y)
      .attr("font-size", size * theme.scale)
      .attr("font-weight", bold ? 650 : 400)
      .attr("text-anchor", anchor)
      .text(t);
  }
  const wrapText = themeTextWrapper(root.node().ownerDocument);
  function block(s, n, size = 14, bold = false) {
    if (!s) return;
    const lines = wrapText(
      s,
      w - 2 * margin,
      size * theme.scale,
      bold ? 650 : 400,
      theme.font,
    );
    for (const t of lines) {
      line(t, margin, pos, size, bold);
      pos += size * theme.scale + 6;
    }
  }
  function labelBlock(name, size = 14, bold = false) {
    if (!name) return;
    line(name, margin, pos, size, bold);
    pos += size * theme.scale + 6;
  }
  const titleLines = title
    ? wrapText(title, w - 2 * margin, theme.title, 650, theme.headingFont)
    : [];
  for (const t of titleLines) {
    line(t, margin, pos, theme.title / theme.scale, true)
      .attr("font-family", theme.headingFont)
      .attr(
        "fill",
        style === "presentation"
          ? "white"
          : style === "policy"
            ? accent
            : mono || style === "report"
              ? "#252525"
              : "#253346",
      );
    pos += theme.title + 6;
  }
  if (header && title) {
    header.attr("height", pos - 8);
    if (style === "policy")
      root
        .append("rect")
        .attr("width", 6)
        .attr("height", pos - 8)
        .attr("fill", accent);
  }
  if (style === "workshop" && title) rule(pos - 7, w - margin, accent, 1.4);
  pos += 12;
  const originalRows =
    v.task === "patterns" &&
    (records !== a.records || ["stack", "grid"].includes(v.chart))
      ? new Map(a.records.map((r, i) => [r, i]))
      : null;
  const groups = [...new Set(records.map((r) => r.group))],
    labels = [...new Set(records.map((r) => r.label))];
  const labelIndex = new Map(labels.map((key, i) => [key, i]));
  const markInk = categoryInk(palette, highlighted, mono);
  function answerEvidence(mark, row) {
    if (!groupedEvidence) return;
    const description = [named("groups", row.group), named("labels", row.label)]
      .filter(Boolean)
      .join(" · ");
    mark
      .attr("data-code", row.label)
      .attr("data-source", row.group)
      .attr("role", "button")
      .attr("tabindex", 0)
      .attr("cursor", "pointer")
      .attr("aria-label", "Read underlying responses: " + description);
  }
  function answerRow(row, y, height) {
    if (!groupedEvidence) return;
    answerEvidence(
      root.append("rect")
        .attr("x", margin)
        .attr("y", y)
        .attr("width", w - 2 * margin)
        .attr("height", height)
        .attr("fill", "transparent"),
      row,
    );
  }
  function bars(list, mark, rowDimension = "labels") {
    if (!list.length) return;
    const max = Math.max(1, ...records.map((r) => r.value)),
      usualLeft = Math.min(w * 0.36, 215),
      left = Math.max(
        usualLeft,
        margin +
          15 +
          textSpace.widest(
            (rowDimension === "groups" ? groups : labels).map((k) =>
              named(rowDimension, k),
            ),
            14,
          ),
      );
    const scale = d3.scaleLinear([0, max], [0, Math.max(165, w - left - 85)]);
    for (const r of list) {
      const key = rowDimension === "groups" ? r.group : r.label;
      line(named(rowDimension, key), margin, pos + 5);
      const colour = markInk(
        groups.length === 1 &&
          labels.length <= palette.length &&
          a.xType !== "ordered" &&
          a.xType !== "number"
          ? labelIndex.get(r.label)
          : Math.max(0, groups.indexOf(r.group)),
        groups.length > 1 ? r.group : r.label,
      );
      if (r.undefinedShare) {
        line("No answers", left, pos + 5, 13);
        answerRow(r, pos - theme.row / 2, theme.row);
        pos += theme.row;
        continue;
      }
      if (mark === "dots")
        pointMark(
          root,
          style,
          left + scale(r.value),
          pos,
          4.6 * theme.scale,
          colour,
          paper,
        );
      else
        horizontalMark(
          root,
          style,
          left,
          pos,
          scale(r.value),
          theme.bar,
          colour,
          paper,
        );
      line(
        num(r.value) + (a.unit.startsWith("%") ? "%" : ""),
        left + scale(r.value) + 9,
        pos + 5,
        13,
      );
      answerRow(r, pos - theme.row / 2, theme.row);
      pos += theme.row;
    }
  }
  if (a.surveyProfile) {
    pos = drawSurveyProfile({
      root,
      wording,
      showPanel,
      analysis: a,
      width: w,
      pos,
      margin,
      theme,
      lineLook: lineEncoding(a, v, palette),
      textSpace,
      named,
      order,
      field,
      wrapText,
      interactive: inspectable,
      paper,
    });
  } else if (a.interviewMap) {
    pos = drawInterviewMap({
      root,
      wording,
      analysis: a,
      width: w,
      margin,
      pos,
      theme,
      scheme,
      textSpace,
      named,
      order,
      field,
      wrapText,
      interactive: inspectable,
      readableText,
      paper,
    });
  } else if (a.themeComparison) {
    pos = drawThemeComparison({
      root,
      wording,
      showPanel,
      analysis: a,
      records,
      chart: v.chart,
      width: w,
      margin,
      pos,
      theme,
      style,
      scheme,
      paper,
      highlighted,
      named,
      wrapText,
      textSpace,
      interactive: inspectable,
      pointMark,
      horizontalMark,
      readableText,
    });
  } else if (
    a.surveyDistribution &&
    ["grid", "table", "dots", "stack", "bars"].includes(v.chart)
  ) {
    pos = drawSurveyDistribution({
      root,
      wording,
      showPanel,
      records,
      analysis: a,
      chart: v.chart,
      width: w,
      margin,
      pos,
      theme,
      style,
      paper,
      scheme,
      highlighted,
      named,
      wrapText,
      textSpace,
      interactive: inspectable,
      pointMark,
      horizontalMark,
      readableText,
    });
  } else if (v.task === "patterns" && !["grid", "stack"].includes(v.chart)) {
    const ranked = a.distinctPatterns != null;
    const namedQuestions = v.patternMode === "together";
    if (namedQuestions)
      for (const [i, name] of a.selectedLabels.entries())
        labelBlock(i + 1 + ". " + named("questions", name), 13);
    const max = Math.max(1, ...records.map((r) => r.value));
    const patternKeys = a.groupLabel
      ? [...new Set(records.map((r) => r.groupValue))]
      : groups.length > 1
        ? groups
        : labels;
    const patternIndex = new Map(patternKeys.map((key, i) => [key, i]));
    let group;
    let visible = true;
    for (const [index, r] of records.entries()) {
      if (r.group && group !== r.group) {
        group = r.group;
        visible = showPanel(named("groups", group), pos);
        if (!visible) continue;
        pos += 8;
        labelBlock(named("groups", group), 15, true);
      }
      if (!visible) continue;
      const rowStart = pos - 16;
      const names = namedQuestions
        ? r.parts.map((p, j) => j + 1 + ". " + p)
        : r.parts;
      const category = named("labels", r.label);
      const label = a.groupLabel
        ? named("subgroups", r.groupValue)
        : ranked && category === r.label
          ? names.join("   ·   ")
          : category;
      const amount = r.undefinedShare
        ? "No answers"
        : a.unit.startsWith("%")
          ? num(r.value) + "% (" + r.n + " of " + r.den + ")"
          : String(r.n);
      const key = a.groupLabel
        ? r.groupValue
        : groups.length > 1
          ? r.group
          : r.label;
      const colour = markInk(patternIndex.get(key), key);
      labelBlock(
        label + "   —   " + amount,
        14,
        Boolean(highlighted && highlighted === key),
      );
      if (v.chart !== "table" && !r.undefinedShare) {
        const end =
          margin +
          ((w - 2 * margin) * r.value) / (a.unit.startsWith("%") ? 100 : max);
        const h = theme.bar * 0.75;
        if (v.chart === "dots") {
          rule(pos, w - margin, mono ? "#dddddd" : "#d6dfdf", 1);
          pointMark(root, style, end, pos, 4 * theme.scale, colour, paper);
        } else
          horizontalMark(
            root,
            style,
            margin,
            pos,
            end - margin,
            h,
            colour,
            paper,
          );
        pos += h / 2 + 10;
      }
      root
        .append("rect")
        .attr("x", margin)
        .attr("y", rowStart)
        .attr("width", w - 2 * margin)
        .attr("height", pos - rowStart)
        .attr("fill", "transparent")
        .attr("data-pattern-row", originalRows?.get(r) ?? index)
        .attr("role", inspectable ? "button" : null)
        .attr("tabindex", inspectable ? 0 : null)
        .attr(
          "aria-label",
          "Read evidence: " +
            (a.groupLabel ? named("groups", r.group) + " · " : "") +
            label,
        )
        .attr("cursor", inspectable ? "pointer" : null)
        .append("title")
        .text("Read the evidence for " + label);
    }
  } else if (v.chart === "gap") {
    pos = drawGap(root, {
      records,
      groups,
      named,
      answerEvidence,
      width: w,
      margin,
      pos,
      palette,
      paper,
      scale: theme.scale,
      line,
    });
  } else if (v.task === "words" && v.chart === "table") {
    pos = drawWordTable({
      root,
      records,
      w,
      margin,
      pos,
      theme,
      interactive,
      sourcesLabel: a.sourcesLabel,
      named,
      textSpace,
    });
  } else if (v.chart === "excerpts") {
    for (const p of a.excerpt) {
      rule(pos - 14, margin + 24, accent, 2);
      labelBlock(
        named("sources", p.source) +
          "  ·  " +
          (p.codes?.map((c) => named("codes", c)).join(", ") || "Text"),
        13,
        true,
      );
      block(p.text, Math.floor((w - 52) / 8));
      pos += 12;
    }
  } else if (v.chart === "table") {
    labelBlock(
      field(
        "tableHeading",
        "Group  /  category                               Value",
      ),
      13,
      true,
    );
    for (const [index, r] of records.entries()) {
      const rowTop = pos - 14;
      const band =
        index % 2 === 0 && style !== "report"
          ? root
              .append("rect")
              .attr("x", margin - 3)
              .attr("y", rowTop)
              .attr("width", w - 2 * margin + 6)
              .attr("fill", d3.interpolateRgb(paper, accent)(0.075))
          : null;
      const emphasise = highlighted && r.label === highlighted;
      labelBlock(
        (r.group ? named("groups", r.group) + "  /  " : "") +
          named("labels", r.label) +
          "     " +
          (r.undefinedShare
            ? "No answers"
            : num(r.value) +
              (a.unit.startsWith("%") ? "%" : "") +
              (r.den != null ? "   (" + r.n + " of " + r.den + ")" : "")),
        14,
        emphasise,
      );
      band?.attr("height", pos - 14 - rowTop);
      answerRow(r, rowTop, pos - 14 - rowTop);
      if (style === "report")
        rule(pos - 14, w - margin, d3.interpolateRgb(paper, accent)(0.35), 0.7);
    }
  } else if (["grid", "density", "presence"].includes(v.chart)) {
    if (a.matrixAxes) {
      for (const [axis, name] of a.matrixAxes.entries()) {
        const label = field(axis ? "axisX" : "axisY", name);
        labelBlock(
          label && (axis ? "Columns · " : "Rows · ") + label,
          13,
          true,
        );
      }
    }
    const labelW = Math.max(
        Math.min(175, w * 0.28),
        12 +
          textSpace.widest(
            groups.map((g) => named("groups", g) || field("unit", a.unit)),
            13,
          ),
      ),
      cw = Math.max(
        65,
        12 +
          textSpace.widest(
            labels.map((l) => named("labels", l)),
            11,
          ),
        (w - labelW - 45) / Math.max(1, labels.length),
      ),
      max = a.unit.startsWith("%")
        ? 100
        : Math.max(1, ...records.map((r) => r.value));
    const heat = d3.scaleLinear([0, 0.5, 1], scheme.ramp);
    root.attr("data-width", Math.max(w, labelW + 45 + cw * labels.length));
    labels.forEach((name, i) =>
      line(
        named("labels", name),
        margin + labelW + (i + 0.5) * cw,
        pos,
        11,
        false,
        "middle",
      ).attr("data-column-key", name),
    );
    pos += 9;
    for (const g of groups) {
      line(named("groups", g) || field("unit", a.unit), margin, pos + 23, 13);
      records
        .filter((r) => r.group === g)
        .forEach((r) => {
          const i = labelIndex.get(r.label),
            value = r.value;
          const quantity = r.undefinedShare
            ? "No answers"
            : num(value) + (a.unit.startsWith("%") ? "%" : "");
          const evidence = [
            named("groups", g),
            named("labels", r.label),
            quantity + (r.den != null ? " (" + r.n + " of " + r.den + ")" : ""),
          ]
            .filter(Boolean)
            .join(" · ");
          const cell = root
            .append("g")
            .attr("data-code", r.label)
            .attr("data-source", g)
            .attr("role", inspectable ? "button" : null)
            .attr("tabindex", inspectable ? 0 : null)
            .attr(
              "aria-label",
              "Read evidence: " +
                named("groups", g) +
                " · " +
                named("labels", r.label) +
                " · " +
                quantity,
            )
            .attr("aria-description", evidence)
            .attr("cursor", inspectable ? "pointer" : null);
          if (v.task === "patterns")
            cell.attr("data-pattern-row", originalRows.get(r));
          cell
            .append("rect")
            .attr("x", margin + labelW + i * cw + 1.5)
            .attr("y", pos)
            .attr("width", cw - 3)
            .attr("height", 33)
            .attr("rx", theme.radius)
            .attr("fill", r.undefinedShare ? paper : heat(value / max))
            .attr("stroke", r.label === highlighted ? accent : "none")
            .attr("stroke-width", 2);
          cell
            .append("text")
            .attr("x", margin + labelW + (i + 0.5) * cw)
            .attr("y", pos + 22)
            .attr("text-anchor", "middle")
            .attr("fill", readableText(heat(value / max)))
            .text(
              r.undefinedShare
                ? "—"
                : num(value) + (a.unit.startsWith("%") ? "%" : ""),
            );
          cell.append("title").text(evidence);
        });
      pos += 37;
    }
  } else if (v.chart === "cumulative") {
    pos = drawCumulative({
      root,
      showPanel,
      integerXExtent: a.integerXExtent,
      records,
      width: w,
      margin,
      pos,
      theme,
      lineLook: lineEncoding(a, v, palette, markInk),
      paper,
      axisName: (key) => field(key, key === "axisX" ? a.x : a.unit),
      groupName: (g) => named("groups", g),
      blockLine: (value, y, bold) => {
        line(value, margin, y, 13, bold);
        return y + 18 * theme.scale;
      },
    });
  } else if (v.chart === "box") {
    pos = drawBoxPlot({
      root,
      integerXExtent: a.integerXExtent,
      records,
      width: w,
      margin,
      pos,
      theme,
      style,
      named,
      markInk,
      paper,
      line,
    });
  } else if (v.chart === "hist" && records.length) {
    const lo = records[0].lo,
      hi = records.at(-1).hi;
    const grouped = a.groupedHistogram;
    const density = grouped && a.histogramAxisUnit !== a.unit;
    const height = (r) => r.height ?? r.value;
    const midpoint = (r) => r.lo + (r.hi - r.lo) / 2;
    const name = (r) => named("labels", r.label);
    const total = (r) => {
      if (r.undefinedShare) return "—";
      return v.measure === "percent" ? num(r.value) + "%" : String(r.n);
    };
    // Never widen an individual interval to fit its text. When even the
    // totals are too close together, list the ranges in order below the axis.
    const left = 65;
    const defaultWidth = w - left - 24;
    let plotWidth = defaultWidth;
    if (grouped) {
      const spacing = textSpace.widest(records.map(total), 12, 650) + 10;
      for (let i = 1; i < records.length; i++) {
        const distance = midpoint(records[i]) - midpoint(records[i - 1]);
        plotWidth = Math.max(plotWidth, (spacing * (hi - lo)) / distance);
      }
    }
    const listRanges = plotWidth > 1.5 * w;
    if (listRanges) plotWidth = defaultWidth;
    textSpace.edge(left + plotWidth);
    const x = d3.scaleLinear(
      [lo === hi ? lo - 0.5 : lo, lo === hi ? hi + 0.5 : hi],
      [left, left + plotWidth],
    );
    const top = pos + (grouped ? 36 : 20),
      bottom = top + 180;
    const y = d3
      .scaleLinear([0, d3.max(records, height) || 1], [bottom, top])
      .nice();
    line(field("axisY", a.histogramAxisUnit ?? a.unit), margin, pos, 12);
    root
      .append("g")
      .attr("transform", "translate(" + left + ",0)")
      .call(
        numericAxis(
          d3.axisLeft(y),
          theme.ticks,
          v.measure === "percent" || density
            ? undefined
            : [0, d3.max(records, (r) => r.n)],
        ),
      );
    const horizontalAxis = d3.axisBottom(x).offset(0);
    if (grouped && !listRanges)
      horizontalAxis
        .tickValues(records.map(midpoint))
        .tickFormat((_, i) => name(records[i]));
    else if (!grouped && records[0].score !== undefined)
      horizontalAxis.tickValues(records.map((r) => r.score)).tickFormat(String);
    else numericAxis(horizontalAxis, theme.ticks + 1, a.integerXExtent);
    const ticks = root
      .append("g")
      .attr("transform", "translate(0," + bottom + ")")
      .call(horizontalAxis);
    let tickDepth = 0;
    if (grouped && !listRanges) {
      const widths = records.map((r) =>
        textSpace.measure(name(r), theme.axis / theme.scale),
      );
      const rotate = records.some((r, i) => {
        const previousEdge = i
          ? x(midpoint(records[i - 1])) + widths[i - 1] / 2 + 10
          : margin;
        return x(midpoint(r)) - widths[i] / 2 < previousEdge;
      });
      if (rotate) {
        ticks
          .selectAll(".tick text")
          .attr("transform", "translate(0,10) rotate(-90)")
          .attr("x", 0)
          .attr("y", 0)
          .attr("dy", "0.35em")
          .attr("text-anchor", "end");
        tickDepth = d3.max(widths);
      } else {
        textSpace.edge(x(midpoint(records.at(-1))) + widths.at(-1) / 2);
      }
    }
    for (const r of records) {
      const start = x(lo === hi ? lo - 0.5 : r.lo),
        end = x(lo === hi ? hi + 0.5 : r.hi),
        gap = grouped ? 0 : Math.min(1, (end - start) * 0.1);
      const binInk = markInk(0, r.label);
      const bar = root
        .append("rect")
        .attr("x", start + gap / 2)
        .attr("y", y(height(r)))
        .attr("width", end - start - gap)
        .attr("height", bottom - y(height(r)))
        .attr(
          "fill",
          style === "report" ? d3.interpolateRgb(paper, binInk)(0.18) : binInk,
        )
        .attr("stroke", style === "report" && r.value ? binInk : grouped ? paper : "none")
        .attr("stroke-width", Math.min(1, (end - start) * 0.1));
      bar.append("title").text(name(r) + " · " + r.n + " of " + r.den);
      if (grouped && r.n) answerEvidence(bar, r);
      if (grouped && !listRanges) {
        const count = line(
          total(r), x(midpoint(r)), y(height(r)) - 6, 12, true, "middle",
        );
        if (!r.n) answerEvidence(count, r);
      }
    }
    pos = bottom + 38 + tickDepth;
    labelBlock(field("axisX", a.x), 13);
    if (listRanges) {
      for (const r of records) {
        const row = line(name(r) + " · " + total(r), margin, pos, 13);
        answerEvidence(row, r);
        pos += 20 * theme.scale;
      }
    }
  } else if (v.chart === "stack") {
    const legendLabels = new Set();
    for (const g of groups) {
      if (!showPanel(named("groups", g) || a.x, pos)) continue;
      const series = records
        .filter((r) => r.group === g)
        .sort((a, b) => labelIndex.get(a.label) - labelIndex.get(b.label));
      for (const r of series) legendLabels.add(r.label);
      const count = series[0]?.den;
      line(
        (named("groups", g) || a.x) +
          (count == null ? "" : " (n = " + count + ")"),
        margin,
        pos,
        13,
        true,
      );
      pos += 9;
      if (count === 0) line("No answers", margin, pos + theme.bar, 12);
      let x = margin;
      for (const r of series) {
        const n = ((w - 2 * margin) * r.value) / 100;
        const segment = root
          .append("rect")
          .attr("x", x)
          .attr("y", pos)
          .attr("width", n)
          .attr("height", theme.bar + 6)
          .attr("stroke", paper)
          .attr("stroke-width", 0.7)
          .attr("fill", markInk(labels.indexOf(r.label), r.label));
        const description = [
          g && named("groups", g),
          named("labels", r.label),
          r.undefinedShare
            ? "No answers"
            : num(r.value) + "% (" + r.n + " of " + r.den + ")",
        ]
          .filter(Boolean)
          .join(" · ");
        segment.append("title").text(description);
        answerEvidence(segment, r);
        if (v.task === "patterns")
          segment
            .attr("data-pattern-row", originalRows.get(r))
            .attr("aria-label", description)
            .attr("role", inspectable ? "button" : null)
            .attr("tabindex", inspectable ? 0 : null);
        x += n;
      }
      pos += 44;
    }
    labels.forEach((l, i) => {
      if (!legendLabels.has(l)) return;
      pointMark(root, style, margin + 4, pos - 4, 4, markInk(i, l), paper);
      line(named("labels", l), margin + 17, pos, 13, l === highlighted);
      pos += 20 * theme.scale;
    });
  } else if (
    v.chart === "model" ||
    v.chart === "scatter" ||
    v.chart === "line"
  ) {
    const isModel = v.chart === "model";
    let predictions = a.predictions || [];
    if (isModel && !a.numericalPredictor) {
      const byLabel = new Map(predictions.map((p) => [p.label, p]));
      predictions = order("predictions", [...byLabel.keys()]).map((key) =>
        byLabel.get(key),
      );
    }
    const ps = isModel
      ? predictions.map((p, i) => ({
          a: a.numericalPredictor ? Number(p.label) : i,
          b: p.value,
          g: "",
          ...p,
        }))
      : a.points;
    if (ps.length) {
      const h = 225,
        left = 68,
        right = w - 29,
        top = pos + 10,
        bottom = top + h;
      const categories = isModel && !a.numericalPredictor;
      const observedX = d3.extent(ps, (p) => p.a);
      const x = pointScale(observedX, [left, right], {
        categorical: categories,
        nice: !a.date,
      });
      const y = pointScale(
        [d3.min(ps, (p) => p.low ?? p.b), d3.max(ps, (p) => p.high ?? p.b)],
        [bottom, top],
        { nice: true },
      );
      let axis = numericAxis(
        d3.axisBottom(x).offset(0),
        theme.ticks,
        isModel ? a.integerPredictorExtent : a.integerXExtent,
      );
      if (categories)
        axis = axis
          .tickValues(ps.map((p) => p.a))
          .tickFormat((i) => named("predictions", ps[i]?.label || ""));
      else if (a.date)
        axis = dateAxis(
          axis,
          observedX,
          theme.ticks,
          ps.every((p) => isUtcMidnight(p.a)),
        );
      const horizontalTicks = root
        .append("g")
        .attr("transform", "translate(0," + bottom + ")")
        .call(axis);
      let tickDepth = 0;
      if (a.date) {
        let lastEdge = -Infinity;
        horizontalTicks.selectAll(".tick").each(function (value) {
          const text = d3.select(this).select("text");
          const half =
            textSpace.measure(text.text(), theme.axis / theme.scale) / 2;
          const centre = x(value);
          if (centre - half < Math.max(4, lastEdge + 8))
            d3.select(this).remove();
          else {
            lastEdge = centre + half;
            textSpace.edge(lastEdge);
          }
        });
      } else if (categories) {
        const names = ps.map((p) => named("predictions", p.label));
        const widest = textSpace.widest(names, theme.axis / theme.scale);
        // Give every category its full name, including the first and last tick.
        if (
          widest + 10 >
          Math.min(
            2 * (x(0) - 4),
            2 * (w - x(names.length - 1) - 4),
            (right - left) / names.length,
          )
        ) {
          horizontalTicks
            .selectAll(".tick text")
            .attr("transform", "translate(0,10) rotate(-90)")
            .attr("x", 0)
            .attr("y", 0)
            .attr("dy", "0.32em")
            .attr("text-anchor", "end");
          tickDepth = widest;
        }
      }
      const verticalAxis = numericAxis(
        d3.axisLeft(y).offset(0),
        theme.ticks,
        isModel ? undefined : a.integerYExtent,
      );
      if (isModel && a.event)
        verticalAxis.tickValues(
          y.ticks(theme.ticks).filter((value) => value >= 0 && value <= 1),
        );
      root
        .append("g")
        .attr("transform", "translate(" + left + ",0)")
        .call(verticalAxis);
      line(field("axisY", a.y || a.unit), margin, pos - 4, 12);
      const series = order("series", [...new Set(ps.map((p) => p.g))]);
      const lineLook =
        v.chart === "line" ? lineEncoding(a, v, palette, markInk) : null;
      for (const [i, g] of series.entries()) {
        const look = lineLook?.(g, i);
        const points = ps.filter((p) => p.g === g).sort((a, b) => a.a - b.a);
        if (v.chart === "line")
          root
            .append("path")
            .attr(
              "d",
              d3
                .line()
                .x((p) => x(p.a))
                .y((p) => y(p.b))(points),
            )
            .attr("fill", "none")
            .attr("stroke", look.colour)
            .attr("data-series-line", g)
            .attr("stroke-width", style === "presentation" ? 3.5 : 2)
            .attr("stroke-dasharray", look.dash);
        for (const p of points) {
          if (isModel)
            root
              .append("line")
              .attr("x1", x(p.a))
              .attr("x2", x(p.a))
              .attr("y1", y(p.low))
              .attr("y2", y(p.high))
              .attr("stroke", markInk(i, g))
              .attr("stroke-width", 2);
          const mark = look
            ? lineMarker(
                root,
                x(p.a),
                y(p.b),
                56 * theme.scale,
                look,
                paper,
                points.length === 1,
              )
            : pointMark(
                root,
                style,
                x(p.a),
                y(p.b),
                4 * theme.scale,
                markInk(i, g),
                paper,
              );
          mark
            ?.append("title")
            .text(
              [
                named("series", g),
                named("predictions", p.label) ||
                  (a.date ? dateLabel(p.a) : p.a),
                num(p.b),
              ]
                .filter((v) => v !== "")
                .join(" · "),
            );
        }
      }
      pos = bottom + 43 + tickDepth;
      labelBlock(field("axisX", a.x || ""), 13);
      for (const [i, g] of series.entries())
        if (g) {
          const look = lineLook?.(g, i);
          if (look) {
            root
              .append("line")
              .attr("x1", margin)
              .attr("x2", margin + 25)
              .attr("y1", pos - 4)
              .attr("y2", pos - 4)
              .attr("stroke", look.colour)
              .attr("stroke-width", 2)
              .attr("stroke-dasharray", look.dash);
            lineMarker(
              root,
              margin + 12,
              pos - 4,
              48 * theme.scale,
              look,
              paper,
            );
          } else {
            pointMark(
              root,
              style,
              margin + 4,
              pos - 4,
              4 * theme.scale,
              markInk(i, g),
              paper,
            );
          }
          line(
            named("series", g),
            margin + (look ? 34 : 17),
            pos,
            13,
            g === highlighted,
          );
          pos += 18;
        }
    }
  } else if (groups.length > 1 && v.chart !== "small") {
    for (const label of labels) {
      if (!showPanel(named("labels", label), pos)) continue;
      line(named("labels", label), margin, pos, 14, true);
      pos += 22;
      bars(
        records.filter((r) => r.label === label),
        v.chart,
        "groups",
      );
      pos += 6;
    }
  } else {
    for (const g of groups) {
      if (!showPanel(named("groups", g) || a.title, pos)) continue;
      if (g) {
        line(named("groups", g), margin, pos, 14, true);
        pos += theme.row;
      }
      bars(
        records.filter((r) => r.group === g),
        v.chart,
      );
      if (g) pos += 10;
    }
  }
  if (
    !(v.task === "patterns" && !a.selectedLabels.length) &&
    !records.length &&
    !a.excerpt?.length &&
    !a.points?.length &&
    !a.predictions?.length
  ) {
    block(
      wording(
        "empty",
        "Message for an empty figure",
        v.task === "words"
          ? "No words to show. Try a different theme, source or common-word setting."
          : "No matching observations.",
      ),
      65,
    );
  }
  sections?.finish?.(pos);
  root
    .selectAll(".tick text")
    .attr("font-size", theme.axis)
    .attr("font-family", theme.font);
  root
    .selectAll(".domain, .tick line")
    .attr("stroke", style === "presentation" ? "#303030" : "#777");
  pos += 8;
  if (style === "report") {
    rule(pos - 3, w - margin, "#777", 0.8);
    pos += 14;
  }
  if (sections?.selection) {
    const { selected, total } = sections.selection;
    const note = figureNote(edits, "selectedExport", selectedPanelsNote)
      .replaceAll("{selected}", String(selected))
      .replaceAll("{total}", String(total));
    block(note, Math.floor((w - 52) / 7.3), 12, true);
  }
  if (
    v.chart === "model" &&
    a.predictions?.some(
      (p) => Number.isFinite(p.low) && Number.isFinite(p.high),
    )
  ) {
    const intervalNote = wording(
      "interval",
      "Note about confidence intervals",
      "The vertical lines show the 95% confidence intervals around the estimates.",
    );
    if (intervalNote) {
      root.attr("data-model-uncertainty", "");
      block(intervalNote, Math.floor((w - 52) / 7.3), 12);
    }
  }
  if (a.answerGroupingNote) {
    const grouping = wording(
      "answerGrouping",
      "How answer options were combined",
      figureGroupingNote(a, named),
    );
    if (grouping) block(grouping, Math.floor((w - 52) / 7.3), 12);
  }
  const note = wording("footer", "Note below the figure", a.note || "", true);
  const footer = [a.unit && field("unit", a.unit), note]
    .filter(Boolean)
    .join(" · ");
  block(footer, Math.floor((w - 52) / 7.3), 12);
  if (v.annotation) {
    pos += 6;
    block(v.annotation, Math.floor((w - 52) / 8), 14);
  }
  const widthFinal = Math.ceil(
    Math.max(
      w,
      Number(root.attr("data-width")) || 0,
      textSpace.right() + margin,
    ),
  );
  if (widthFinal > w + 2)
    root
      .attr("data-wide-labels", "")
      .style("--full-label-width", widthFinal + "px");
  root
    .attr("viewBox", "0 0 " + widthFinal + " " + (pos + 14))
    .attr("width", widthFinal)
    .attr("height", pos + 14);
  root
    .insert("rect", ":first-child")
    .attr("width", "100%")
    .attr("height", "100%")
    .attr("fill", paper);
  return root.node();
}
export function combinedSVG(figures, layout = "horizontal") {
  const ns = "http://www.w3.org/2000/svg",
    out = document.createElementNS(ns, "svg");
  let dx = 0,
    dy = 0,
    width = 0,
    height = 0;
  for (const f of figures) {
    const copy = f.cloneNode(true),
      w = Number(f.getAttribute("width")),
      h = Number(f.getAttribute("height"));
    copy.setAttribute("x", dx);
    copy.setAttribute("y", dy);
    out.append(copy);
    width = Math.max(width, dx + w);
    height = Math.max(height, dy + h);
    if (layout === "horizontal") dx += w + 14;
    else dy += h + 14;
  }
  out.setAttribute("width", width);
  out.setAttribute("height", height);
  out.setAttribute("viewBox", "0 0 " + width + " " + height);
  return out;
}
export function blobSave(blob, name) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.download = name;
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
export async function exportSVG(svg, type) {
  const xml = new XMLSerializer().serializeToString(svg),
    blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
  if (type === "svg") {
    blobSave(blob, "data-visualiser.svg");
    return;
  }
  const url = URL.createObjectURL(blob);
  try {
    const im = new Image();
    im.src = url;
    await im.decode();
    const cv = document.createElement("canvas");
    const scale = Math.min(2, 12000 / Math.max(im.width, im.height));
    cv.width = im.width * scale;
    cv.height = im.height * scale;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(im, 0, 0, cv.width, cv.height);
    const png = await new Promise((r) => cv.toBlob(r, "image/png"));
    if (!png)
      throw Error("Could not create PNG. Select fewer records or use SVG.");
    if (type === "copy")
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": png }),
      ]);
    else blobSave(png, "data-visualiser.png");
  } finally {
    URL.revokeObjectURL(url);
  }
}
