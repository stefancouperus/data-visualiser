import { scaleLinear, utcTicks } from "d3";

// Keep the full axis frame while leaving room for markers and intervals.
// Categories occupy equal slots; numerical and time values keep their true spacing.
export function pointScale(
  domain,
  range,
  { categorical = false, nice = false } = {},
) {
  const scale = scaleLinear(domain, range);
  if (categorical) return scale.domain([domain[0] - 0.5, domain[1] + 0.5]);
  if (nice) scale.nice();
  const [low, high] = scale.domain();
  const span = Math.abs(range[1] - range[0]);
  if (low === high || !span) return scale;
  const inset = Math.min(16, 0.04 * span);
  const extra = (high - low) * (inset / (span - 2 * inset));
  return scale.domain([low - extra, high + extra]);
}

const day = 86_400_000;

export function isUtcMidnight(value) {
  return +value % day === 0;
}

export function dateLabel(value) {
  const iso = new Date(value).toISOString();
  return isUtcMidnight(value)
    ? iso.slice(0, 10)
    : iso.replace("T", " ").replace(/(?::00)?\.000Z$|Z$/, "");
}

export function dateAxis(axis, [low, high], count, dateOnly) {
  // Calendar days are the smallest meaningful interval for date-only surveys.
  const target = dateOnly ? Math.min(count, (high - low) / day) : count;
  const ticks = low === high ? [new Date(low)] : utcTicks(low, high, target);
  return axis.tickValues(ticks).tickFormat(dateLabel);
}
