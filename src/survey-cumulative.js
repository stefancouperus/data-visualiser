import { lineMarker } from "./line-appearance.js";
import {
  axisBottom,
  axisLeft,
  curveStepAfter,
  extent,
  line as steppedLine,
  scaleLinear,
} from "d3";
import { hasDefinedOptions, numericAnswer } from "./survey-answers.js";
import { numericAxis, wholeNumberExtent } from "./numeric-axis.js";
import { comparisonGroups, orderedGroups, surveyGroupReader } from "./survey-grouping.js";

// Each step includes all valid answers at that value, including ties.
export function cumulativeAnswers(base, rows, v, x, y, table) {
  const split = v.task !== "one";
  const readGroup = split && surveyGroupReader(y);
  const counts = new Map();
  let valid = 0;
  for (const row of rows) {
    const group = split ? readGroup(row) : "";
    const value = numericAnswer(row[x.id]);
    if (split && !group) continue;
    if (!counts.has(group)) counts.set(group, new Map());
    if (!Number.isFinite(value)) continue;
    const values = counts.get(group);
    values.set(value, (values.get(value) || 0) + 1);
    valid++;
  }
  const order = split
    ? hasDefinedOptions(y)
      ? comparisonGroups(y, new Set(counts.keys()), table, v, true)
      : orderedGroups(y, new Set(counts.keys()))
    : [...counts.keys()];
  const records = [];
  const emptyGroups = [];
  for (const group of order) {
    const values = counts.get(group);
    if (!values?.size) {
      if (group) emptyGroups.push(group);
      continue;
    }
    const den = [...values.values()].reduce((sum, n) => sum + n, 0);
    let cumulative = 0;
    for (const [threshold, n] of [...values].sort((a, b) => a[0] - b[0])) {
      cumulative += n;
      records.push({
        group,
        label: String(threshold),
        threshold,
        den,
        n: cumulative,
        value: (100 * cumulative) / den,
      });
    }
  }
  return {
    ...base,
    records,
    integerXExtent: wholeNumberExtent(records, (r) => r.threshold, x),
    unit: "% at or below each value",
    note:
      valid +
      " of " +
      rows.length +
      " selected records have a numerical answer" +
      (split ? " and a recorded group. Each group uses its own total." : ".") +
      (emptyGroups.length
        ? " No numerical answers in " +
          emptyGroups.slice(0, 6).join(", ") +
          (emptyGroups.length > 6
            ? " and " + (emptyGroups.length - 6) + " further groups"
            : "") +
          "."
        : ""),
  };
}

// Separate panels share both axes, also when two groups have very different ranges.
export function drawCumulative({
  root,
  showPanel,
  integerXExtent,
  records,
  axisName,
  groupName,
  width,
  margin,
  pos,
  theme,
  lineLook,
  paper,
  blockLine,
}) {
  if (!records.length) return pos;
  const byGroup = new Map();
  for (const r of records) {
    if (!byGroup.has(r.group)) byGroup.set(r.group, []);
    byGroup.get(r.group).push(r);
  }
  const [min, max] = extent(records, (r) => r.threshold);
  const pad =
    min === max
      ? integerXExtent
        ? 1
        : Math.max(1, Math.abs(min) * 0.04)
      : (max - min) * 0.03;
  const x = scaleLinear(
    [min - pad, max + pad],
    [margin + 40, width - margin - 10],
  ).nice(theme.ticks);
  const xTitle = axisName("axisX");
  const yTitle = axisName("axisY");
  let idx = 0;
  for (const [group, steps] of byGroup) {
    const appearance = lineLook(group, idx++);
    if (!showPanel(groupName(group) || xTitle, pos)) continue;
    steps.sort((a, b) => a.threshold - b.threshold);
    if (group)
      pos = blockLine(
        groupName(group) + "  (n = " + steps[0].den + ")",
        pos,
        true,
      );
    pos = blockLine(yTitle, pos, false);
    const top = pos + 5,
      bottom = top + 145 * theme.scale;
    const y = scaleLinear([0, 100], [bottom, top]);
    root
      .append("g")
      .attr("transform", "translate(" + x.range()[0] + ",0)")
      .call(
        axisLeft(y)
          .tickValues([0, 25, 50, 75, 100])
          .tickFormat((t) => t + "%"),
      );
    root
      .append("g")
      .attr("transform", "translate(0," + bottom + ")")
      .call(numericAxis(axisBottom(x), theme.ticks, integerXExtent));
    const coordinates = [
      { threshold: x.domain()[0], value: 0 },
      ...steps,
      { threshold: x.domain()[1], value: 100 },
    ];
    root
      .append("path")
      .attr("data-cumulative-group", group)
      .attr("fill", "none")
      .attr("stroke", appearance.colour)
      .attr("stroke-dasharray", appearance.dash)
      .attr("stroke-width", 2.6)
      .attr(
        "d",
        steppedLine()
          .x((d) => x(d.threshold))
          .y((d) => y(d.value))
          .curve(curveStepAfter)(coordinates),
      );
    if (appearance.marker !== "none")
      for (const r of steps)
        lineMarker(root, x(r.threshold), y(r.value), 36 * theme.scale, appearance, paper);
    pos = blockLine(xTitle, bottom + 37 * theme.scale, false) + 12;
  }
  return pos;
}
