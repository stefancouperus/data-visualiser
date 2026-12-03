import { lineEncoding, lineMarker } from "./line-appearance.js";
import { profileLayout, profileCells } from "./survey-profile-chart.js";
import { pointScale } from "./point-axis.js";
import {
  create,
  curveStepAfter,
  extent,
  format,
  group,
  line,
  max,
  min,
  scaleLinear,
} from "d3";
import { figurePresentation } from "./figure-edits.js";
import {
  categoryInk,
  highlightChoices,
  paletteFor,
  paperFor,
  seriesColour,
  styleFor,
} from "./figure-styles.js";

// These previews draw the same calculated records as the large figure.
// Labels, footnotes and long legends belong in the full-size preview. Where the
// card shows the first few rows/series, the gallery displays that limit in text.
const W = 144,
  H = 54,
  inset = 4;
const left = inset,
  right = W - inset,
  bottom = H - 3;
const distinct = (values) => [...new Set(values)];
const fmt = format(".3~g");
const usable = (r) => r && !r.undefinedShare && Number.isFinite(r.value);

function percentagePanel(index, count) {
  const height = H / count;
  // Leave room for complete marker shapes even at exactly 0% or 100%.
  return scaleLinear([0, 100], [(index + 1) * height - 5, index * height + 5]);
}

export function surveyThumbnail(analysis, view, datasetKind) {
  const root = create("svg")
    .attr("xmlns", "http://www.w3.org/2000/svg")
    .attr("viewBox", `0 0 ${W} ${H}`)
    .attr("width", W)
    .attr("height", H);
  const { records, named, order } = figurePresentation(analysis, view);
  const scheme = paletteFor(styleFor(view.style), view.palette);
  const ink = (i) => seriesColour(scheme.series, i);
  const highlighted =
    view.style === "policy" &&
    view.highlight &&
    highlightChoices(analysis, view).includes(view.highlight)
      ? view.highlight
      : null;
  const lineLook = lineEncoding(
    analysis,
    view,
    scheme.series,
    view.chart === "profile"
      ? null
      : categoryInk(scheme.series, highlighted, view.palette === "grey"),
  );
  const paper = paperFor(styleFor(view.style), view.palette === "grey");
  const bounds = new Set();
  function first(items, n, noun) {
    if (items.length > n) bounds.add(`First ${n} of ${items.length} ${noun}`);
    return items.slice(0, n);
  }
  const rect = (x, y, width, height, fill) =>
    root
      .append("rect")
      .attr("x", x)
      .attr("y", y)
      .attr("width", Math.max(0, width))
      .attr("height", Math.max(0, height))
      .attr("fill", fill);
  const stroke = (x1, y1, x2, y2, colour, width = 1) =>
    root
      .append("line")
      .attr("x1", x1)
      .attr("y1", y1)
      .attr("x2", x2)
      .attr("y2", y2)
      .attr("stroke", colour)
      .attr("stroke-width", width);
  const dot = (x, y, r, colour) =>
    root
      .append("circle")
      .attr("cx", x)
      .attr("cy", y)
      .attr("r", r)
      .attr("fill", colour);
  const text = (x, y, value, anchor = "start") =>
    root
      .append("text")
      .attr("x", x)
      .attr("y", y)
      .attr("text-anchor", anchor)
      .attr("font-family", "system-ui, sans-serif")
      .attr("font-size", 8)
      .attr("fill", "#324459")
      .text(value);
  const yAt = (i, n) => 3 + ((i + 0.5) * (H - 6)) / n;
  const percent = (analysis.unit || "").startsWith("%");
  const magnitude = scaleLinear(
    [0, percent ? 100 : max(records, (r) => (usable(r) ? r.value : 0)) || 1],
    [left, right],
  );
  const key = (a, b) => JSON.stringify([a, b]);
  const dist = analysis.surveyDistribution;
  const themes = analysis.themeComparison;
  const groupKey = (r) => (dist || themes ? r.groupValue : r.group);
  const groups = distinct(records.map(groupKey));
  const colours =
    dist || themes
      ? new Map(
          analysis.groupSizes.map(({ group, colourIndex }, i) => [
            group,
            ink(colourIndex ?? i),
          ]),
        )
      : new Map(groups.map((g, i) => [g, ink(i)]));
  const includesGroups = groups.length > 1;
  function empty() {
    text(W / 2, H / 2 + 3, "No data in this view", "middle");
  }

  function profile() {
    const { levels, groupSeries, panels, series } = profileLayout(
      analysis,
      order,
    );
    const lookup = profileCells(analysis.records, groupSeries);
    const shown = first(panels, 2, "panels");
    const keys = first(series, 6, "series");
    const stride = (right - left) / levels.length;
    shown.forEach((panel, index) => {
      const y = percentagePanel(index, shown.length);
      stroke(left, y(0), right, y(0), "#d2d7de");
      keys.forEach((key, i) => {
        const look = lineLook(key, i);
        const offset =
          (i - (keys.length - 1) / 2) *
          Math.min(1.7, (0.58 * stride) / keys.length);
        const points = levels.map((level, j) => {
          const cell = lookup.get(panel)?.get(key)?.get(level)?.r;
          return usable(cell)
            ? [left + (j + 0.5) * stride + offset, y(cell.value)]
            : null;
        });
        if (analysis.surveyProfile.ordered)
          root
            .append("path")
            .attr("d", line().defined(Boolean)(points))
            .attr("fill", "none")
            .attr("stroke", look.colour)
            .attr("stroke-dasharray", look.dash)
            .attr("stroke-width", 1.3);
        points.forEach((pt, j) => {
          if (pt)
            lineMarker(
              root,
              pt[0],
              pt[1],
              11,
              look,
              paper,
              !points[j - 1] && !points[j + 1],
            );
        });
      });
    });
  }
  function matrix(asTable) {
    const rowKey = (r) =>
      dist ? key(r.fieldId, r.label) : themes ? r.label : r.group;
    const colKey = (r) => (dist || themes ? r.groupValue : r.label);
    const grid = group(records, rowKey, colKey);
    const rows = first([...grid.keys()], asTable ? 4 : 8, "rows");
    const cols = first(
      analysis.interviewMap === "overlap"
        ? order("groups", analysis.selectedLabels)
        : distinct(records.map(colKey)),
      asTable ? 4 : analysis.interviewMap === "sequence" ? 12 : 10,
      "columns",
    );
    const heat = scaleLinear([0, 0.5, 1], scheme.ramp);
    const maximum = percent
      ? 100
      : max(records, (r) => (usable(r) ? r.value : 0)) || 1;
    const h = (H - 4) / rows.length,
      w = (W - 6) / cols.length;
    rows.forEach((name, j) =>
      cols.forEach((col, i) => {
        const r = grid.get(name).get(col)?.[0];
        const x = 3 + i * w,
          y = 2 + j * h;
        const colour =
          analysis.interviewMap && r?.n === 0
            ? paperFor(styleFor(view.style), view.palette === "grey")
            : usable(r)
              ? heat(r.value / maximum)
              : "#fff";
        rect(
          x,
          y,
          w - 1,
          h - 1,
          asTable ? (j % 2 ? "#fff" : "#edf1f6") : colour,
        );
        if (asTable)
          text(
            x + w / 2,
            y + h / 2 + 2.8,
            usable(r) ? fmt(r.value) + (percent ? "%" : "") : "–",
            "middle",
          );
        else if (!usable(r)) stroke(x, y + h - 2, x + w - 2, y + 1, "#adb8c7");
      }),
    );
  }
  function rowsChart() {
    // Theme comparisons draw one block per theme, with the interviews or groups inside it.
    const series = themes
      ? [...group(records, (r) => r.label).values()].flat()
      : records;
    const shown = first(series, view.chart === "table" ? 4 : 7, "rows");
    const rowName = (r) =>
      [named("groups", r.group), named("labels", r.label)]
        .filter(Boolean)
        .join(" / ");
    let tableWidth = W;
    if (view.chart === "table") {
      const ctx = root
        .node()
        .ownerDocument.createElement("canvas")
        .getContext("2d");
      ctx.font = "8px system-ui, sans-serif";
      for (const r of shown)
        tableWidth = Math.max(
          tableWidth,
          45 + Math.ceil(ctx.measureText(rowName(r)).width),
        );
      root.attr("viewBox", `0 0 ${tableWidth} ${H}`);
    }
    const h = Math.min(8, ((H - 6) / shown.length) * 0.7);
    const coloursByLabel = new Map(
      distinct(records.map((r) => r.label)).map((label, i) => [label, ink(i)]),
    );
    shown.forEach((r, i) => {
      const y = yAt(i, shown.length);
      if (view.chart === "table") {
        if (i % 2 === 0)
          rect(left, y - 5, tableWidth - 2 * inset, 11, "#eaf0f7");
        text(left + 2, y + 3, rowName(r));
        text(
          tableWidth - inset - 2,
          y + 3,
          usable(r) ? fmt(r.value) + (percent ? "%" : "") : "–",
          "end",
        );
      } else {
        const x = usable(r) && magnitude(r.value);
        const colour =
          dist || themes || includesGroups
            ? colours.get(groupKey(r))
            : ["number", "ordered"].includes(analysis.xType)
              ? ink(0)
              : coloursByLabel.get(r.label);
        if (view.chart === "dots") stroke(left, y, right, y, "#dbe2ea", 0.8);
        if (!usable(r)) text(left + 2, y + 2, "–");
        else if (view.chart === "dots") dot(x, y, Math.min(h / 2, 2.9), colour);
        else rect(left, y - h / 2, x - left, h, colour);
      }
    });
  }
  function stacks() {
    const byAnswer = dist && analysis.percentBase === "answer";
    const byStrip = group(records, (r) =>
      dist
        ? key(r.fieldId, byAnswer ? r.label : r.groupValue)
        : themes
          ? r.label
          : r.group,
    );
    const strips = first([...byStrip.values()], 5, "bars");
    const part = (r) => (byAnswer || themes ? r.groupValue : r.label);
    const shades =
      byAnswer || themes
        ? colours
        : new Map(
            distinct((dist ? analysis.records : records).map(part)).map(
              (k, i) => [k, ink(i)],
            ),
          );
    strips.forEach((strip, i) => {
      const y = yAt(i, strips.length),
        h = Math.min(14, ((H - 6) / strips.length) * 0.72);
      const cells = first(strip, 14, "segments");
      let x = left;
      for (const r of cells) {
        if (!usable(r)) continue;
        const w = ((right - left) * r.value) / 100;
        if (w > 0)
          rect(x, y - h / 2, w, h, shades.get(part(r)))
            .attr("stroke", "white")
            .attr("stroke-width", 0.4);
        x += w;
      }
      if (!strip.some(usable)) text(left, y + 2, "–");
    });
  }
  function panels() {
    const series = first(
      [...group(records, (r) => r.group).values()],
      3,
      "panels",
    );
    const panel = (right - left) / series.length;
    series.forEach((rows, i) => {
      const shown = first(rows, 6, "rows");
      const start = left + i * panel;
      stroke(start, 3, start, bottom, "#b9c4cf");
      shown.forEach((r, j) => {
        const h = Math.min(8, ((H - 6) / shown.length) * 0.7);
        if (usable(r))
          rect(
            start + 1,
            yAt(j, shown.length) - h / 2,
            ((magnitude(r.value) - left) * (panel - 7)) / (right - left),
            h,
            ink(i),
          );
      });
    });
  }
  function pairs() {
    const byAnswer = first(
      [...group(records, (r) => r.label).values()],
      6,
      "answers",
    );
    byAnswer.forEach((rs, i) => {
      if (rs.length !== 2 || !rs.every(usable)) return;
      const y = yAt(i, byAnswer.length),
        p = rs.map((r) => left + ((right - left) * r.value) / 100);
      stroke(p[0], y, p[1], y, "#8493a4", 1.6);
      dot(p[0], y, 2.8, "white")
        .attr("stroke", ink(0))
        .attr("stroke-width", 1.4);
      dot(p[1], y, 2.3, ink(1));
    });
  }
  function numerical() {
    if (view.chart === "hist") {
      const x = scaleLinear([records[0].lo, records.at(-1).hi], [left, right]);
      const height = (r) => r.height ?? r.value;
      const y = scaleLinear(
        [0, max(records, height) || 1],
        [bottom, 3],
      );
      for (const r of records) {
        const one = records.length === 1;
        const width = one ? right - left : x(r.hi) - x(r.lo);
        const gap = analysis.groupedHistogram ? 0 : Math.min(0.6, width * 0.1);
        const bar = rect(
          (one ? left : x(r.lo)) + gap / 2,
          y(height(r)),
          width - gap,
          bottom - y(height(r)),
          ink(0),
        );
        if (analysis.groupedHistogram)
          bar.attr("stroke", paper).attr("stroke-width", Math.min(0.6, width * 0.1));
      }
    } else if (view.chart === "box") {
      const valid = records.filter((r) => r.n);
      const x = scaleLinear(
        [min(valid, (r) => r.minimum), max(valid, (r) => r.maximum)],
        [left, right],
      );
      const shown = first(records, 4, "groups");
      shown.forEach((r, i) => {
        const y = yAt(i, shown.length),
          h = Math.min(12, ((H - 6) / shown.length) * 0.6);
        if (!r.n) {
          text(left, y + 2, "–");
          return;
        }
        stroke(x(r.minimum), y, x(r.maximum), y, ink(i));
        for (const end of [r.minimum, r.maximum])
          stroke(x(end), y - h / 3, x(end), y + h / 3, ink(i));
        rect(
          x(r.lowerQuartile),
          y - h / 2,
          x(r.upperQuartile) - x(r.lowerQuartile),
          h,
          "#fff",
        ).attr("stroke", ink(i));
        stroke(x(r.median), y - h / 2, x(r.median), y + h / 2, ink(i), 2);
      });
    } else {
      const x = scaleLinear(
        extent(records, (r) => r.threshold),
        [left + 2, right - 2],
      );
      const panels = first(
        [...group(records, (r) => r.group).values()],
        3,
        "groups",
      );
      panels.forEach((steps, i) => {
        const look = lineLook(steps[0].group, i);
        const y = percentagePanel(i, panels.length);
        // All thresholds are used. Steps mapping to one display pixel share
        // its final cumulative value; original percentages are never recomputed.
        const pixels = new Map();
        for (const r of steps)
          pixels.set(Math.round(x(r.threshold)), y(r.value));
        const points = [
          [left, y(0)],
          ...[...pixels].sort((a, b) => a[0] - b[0]),
          [right, y(100)],
        ];
        root
          .append("path")
          .attr("d", line().curve(curveStepAfter)(points))
          .attr("fill", "none")
          .attr("stroke", look.colour)
          .attr("stroke-dasharray", look.dash)
          .attr("stroke-width", 1.7);
        if (look.marker !== "none")
          for (const [px, py] of pixels)
            lineMarker(root, px, py, 10, look, paper);
      });
    }
  }
  function pointsChart() {
    const model = view.chart === "model";
    const byLabel = new Map(
      (analysis.predictions || []).map((p) => [p.label, p]),
    );
    const keys =
      model && !analysis.numericalPredictor
        ? order("predictions", [...byLabel.keys()])
        : [...byLabel.keys()];
    const points = model
      ? keys.map((label, i) => {
          const p = byLabel.get(label);
          return {
            a: analysis.numericalPredictor ? Number(label) : i,
            b: p.value,
            low: p.low,
            high: p.high,
            g: "",
          };
        })
      : analysis.points;
    if (!points?.length) {
      empty();
      return;
    }
    const x = pointScale(
      extent(points, (p) => p.a),
      [left, right],
      {
        categorical: model && !analysis.numericalPredictor,
        nice: !analysis.date,
      },
    );
    const y = pointScale(
      [min(points, (p) => p.low ?? p.b), max(points, (p) => p.high ?? p.b)],
      [bottom - 1, 3],
      { nice: true },
    );
    const shown = first(points, 180, model ? "estimates" : "points");
    const grouped = group(shown, (p) => p.g);
    const allSeries = order("series", distinct(points.map((p) => p.g)));
    allSeries.forEach((g, i) => {
      const series = grouped.get(g);
      if (!series) return;
      const look = view.chart === "line" ? lineLook(g, i) : null;
      if (view.chart === "line")
        root
          .append("path")
          .attr("fill", "none")
          .attr("stroke", look.colour)
          .attr("stroke-dasharray", look.dash)
          .attr("stroke-width", 1.4)
          .attr(
            "d",
            line()
              .x((p) => x(p.a))
              .y((p) => y(p.b))([...series].sort((a, b) => a.a - b.a)),
          );
      for (const p of series) {
        if (model && Number.isFinite(p.low) && Number.isFinite(p.high))
          stroke(x(p.a), y(p.low), x(p.a), y(p.high), ink(i));
        if (look)
          lineMarker(
            root,
            x(p.a),
            y(p.b),
            11,
            look,
            paper,
            series.length === 1,
          );
        else dot(x(p.a), y(p.b), model ? 2.7 : 1.65, ink(i));
      }
    });
  }

  if (["model", "line", "scatter"].includes(view.chart)) pointsChart();
  else if (view.chart === "excerpts" && analysis.excerpt?.length) {
    if (datasetKind === "text") {
      const count = analysis.excerpt.length;
      text(
        W / 2,
        H / 2 + 3,
        count + (count === 1 ? " matching passage" : " matching passages"),
        "middle",
      );
    } else {
      const shown = first(analysis.excerpt, 2, "answers");
      shown.forEach((r, i) =>
        text(
          left,
          yAt(i, shown.length) + 2,
          r.text.length > 27 ? r.text.slice(0, 26).trimEnd() + "…" : r.text,
        ),
      );
    }
  } else if (!records.length) empty();
  else if (view.chart === "profile") profile();
  else if (["hist", "cumulative", "box"].includes(view.chart)) numerical();
  else if (
    ["grid", "density", "presence", "overlap", "sequence"].includes(
      view.chart,
    ) ||
    (view.chart === "table" && (dist || themes))
  )
    matrix(view.chart === "table");
  else if (view.chart === "stack") stacks();
  else if (view.chart === "gap") pairs();
  else if (view.chart === "small") panels();
  else rowsChart();
  return { svg: root.node(), note: [...bounds].join(" · ") };
}
