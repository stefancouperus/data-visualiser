import { ticks } from "d3";
import { numericAnswer } from "./survey-answers.js";

// Keep a decimal scale even if a filter happens to leave only whole answers.
// The tick range itself comes from the plotted observations.
export function wholeNumberExtent(values, read = numericAnswer, field) {
  if (
    field?.levels?.some((value) => {
      const n = numericAnswer(value);
      return Number.isFinite(n) && !Number.isSafeInteger(n);
    })
  )
    return;
  let low = Infinity;
  let high = -Infinity;
  for (const value of values) {
    const n = read(value);
    if (!Number.isFinite(n)) continue;
    if (!Number.isSafeInteger(n)) return;
    low = Math.min(low, n);
    high = Math.max(high, n);
  }
  if (low <= high) return [low, high];
}

export function numericAxis(axis, count, integerExtent) {
  if (!integerExtent) return axis.ticks(count);
  const [low, high] = integerExtent;
  const positions =
    low === high ? [low] : ticks(low, high, Math.min(count, high - low));
  return axis.tickValues(positions).tickFormat(String);
}
