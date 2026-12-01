const number = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 });

export function profileReading(summary) {
  const groups = summary.surveyProfile.groupSeries;
  const buckets = new Map();
  for (const cell of summary.records) {
    if (cell.undefinedShare || !(cell.den > 0)) continue;
    const facet = groups ? cell.fieldId : cell.groupValue;
    const key = JSON.stringify([facet, cell.label]);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(cell);
  }
  let best;
  for (const cells of buckets.values()) {
    if (cells.length < 2) continue;
    const larger = cells.filter((c) => c.den >= 5);
    const pool = larger.length >= 2 ? larger : cells;
    const ordered = [...pool].sort((a, b) => a.n / a.den - b.n / b.den);
    const left = ordered[0],
      right = ordered.at(-1);
    const gap = 100 * (right.n / right.den - left.n / left.den);
    const small = pool !== larger;
    if (
      !best ||
      (best.small && !small) ||
      (small === best.small && gap > best.gap)
    )
      best = { left, right, gap, small };
  }
  const facts = [];
  if (best) {
    const { left, right, small } = best;
    const name = (c) => (groups ? c.groupValue : c.question);
    const rate = (c) => number.format((100 * c.n) / c.den) + "%";
    const facet = groups ? left.question : left.groupValue;
    const prefix = facet ? "In “" + facet + "”, " : "";
    facts.push(
      prefix +
        "“" +
        left.label +
        "” accounted for " +
        left.n +
        " of " +
        left.den +
        " answers (" +
        rate(left) +
        ") for “" +
        name(left) +
        "” and " +
        right.n +
        " of " +
        right.den +
        " (" +
        rate(right) +
        ") for “" +
        name(right) +
        "”.",
    );
    if (small)
      facts.push(
        "At least one of these percentages is based on fewer than five answers.",
      );
  } else
    facts.push(
      "There are too few comparable percentages on the displayed scale to describe a difference.",
    );
  facts.push(
    "Each percentage uses the people who answered that question. To check whether the same respondents chose particular answers, open Which answers people gave together.",
  );
  return { facts, comparable: !!best, small: best?.small || false };
}
