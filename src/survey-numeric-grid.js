import { bisectRight, extent, scaleLinear, ticks } from "d3";
import { numericAnswer } from "./survey-answers.js";
import { wholeNumberExtent } from "./numeric-axis.js";

function bands(values, target, field) {
  const integers = wholeNumberExtent(values, undefined, field);
  if (integers && integers[1] - integers[0] < 12) {
    const [low, high] = integers;
    const ranges = Array.from({ length: high - low + 1 }, (_, i) => {
      const value = low + i;
      return { start: value, end: value, last: true, label: String(value) };
    });
    return { ranges, index: (value) => value - low };
  }
  // Using the observed extremes as bin edges can leave narrow end bins that
  // look the same size as every other cell. Round the entire axis first.
  const [lo, hi] = scaleLinear().domain(extent(values)).nice(target).domain();
  const cuts = ticks(lo, hi, target).filter((n) => n > lo && n < hi);
  const edges = [lo, ...cuts, hi];
  const ranges = edges.slice(1).map((end, i) => {
    const start = edges[i],
      last = i === cuts.length;
    return {
      start,
      end,
      last,
      label:
        start === end ? String(start) : start + (last ? " to " : " to <") + end,
    };
  });
  return { ranges, index: (n) => bisectRight(cuts, n) };
}

export function numericGrid(base, rows, x, y, v) {
  if (
    x.type !== "number" ||
    y?.type !== "number" ||
    x.id === y.id ||
    !["two", "group"].includes(v.task) ||
    v.z
  )
    throw Error(
      "Choose two different numerical questions and one series for a response density heatmap.",
    );
  const pairs = [];
  for (const r of rows) {
    const a = numericAnswer(r[x.id]),
      b = numericAnswer(r[y.id]);
    if (Number.isFinite(a) && Number.isFinite(b)) pairs.push([a, b]);
  }
  const records = [];
  if (pairs.length) {
    const target = Math.min(8, Math.ceil(Math.sqrt(pairs.length)));
    const xs = bands(
        pairs.map((p) => p[0]),
        target,
        x,
      ),
      ys = bands(
        pairs.map((p) => p[1]),
        target,
        y,
      );
    const counts = ys.ranges.map(() => xs.ranges.map(() => 0));
    for (const [a, b] of pairs) counts[ys.index(b)][xs.index(a)]++;
    for (let j = ys.ranges.length - 1; j >= 0; j--) {
      const yr = ys.ranges[j];
      xs.ranges.forEach((xr, i) => {
        const n = counts[j][i];
        records.push({
          label: xr.label,
          group: yr.label,
          xRange: xr,
          yRange: yr,
          n,
          den: pairs.length,
          value: n,
        });
      });
    }
  }
  return {
    ...base,
    records,
    matrixAxes: [y.label, x.label],
    unit: "Number of paired responses",
    note:
      pairs.length +
      " of " +
      rows.length +
      " selected records have two numerical answers. Each complete response appears in exactly one cell.",
  };
}

export function matchesNumericCell(row, view, cell) {
  const inside = (value, range) =>
    Number.isFinite(value) &&
    value >= range.start &&
    (range.last ? value <= range.end : value < range.end);
  return (
    inside(numericAnswer(row[view.x]), cell.xRange) &&
    inside(numericAnswer(row[view.y]), cell.yRange)
  );
}
