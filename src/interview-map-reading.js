const quote = (s) => "“" + s + "”";
const passages = (n) => (n === 1 ? "passage" : "passages");

function share(n, den, requested) {
  if (!requested || !den) return "";
  return (
    " That is " +
    new Intl.NumberFormat("en-GB", {
      style: "percent",
      maximumFractionDigits: 1,
    }).format(n / den) +
    "."
  );
}

function pairCount(cell, interviews, percentage, names) {
  const name = (id) => names.get(id) ?? id;
  const labels =
    cell.group === cell.label
      ? quote(name(cell.group))
      : "both " + quote(name(cell.group)) + " and " + quote(name(cell.label));
  const unit = interviews
    ? "selected interview" + (cell.den === 1 ? "" : "s")
    : "included original " + passages(cell.den);
  return (
    `${cell.n} of the ${cell.den} ${unit} carried ${labels}.` +
    share(cell.n, cell.den, percentage)
  );
}

function positionCount(cells, theme, total, section, percentage) {
  const n = cells.reduce((sum, r) => sum + r.n, 0);
  const den = section ? cells.reduce((sum, r) => sum + r.den, 0) : total;
  const where = section ? " at " + section + " in the supplied order" : "";
  return (
    `${quote(theme)} was coded in ${n} of ${den} included original ${passages(den)}${where}.` +
    share(n, den, percentage)
  );
}

function position(start, end) {
  return start === end ? "position " + start : "positions " + start + "–" + end;
}

// Read the full calculated matrix. The chat preview can contain only some of its rows.
export function interviewMapInsights(view) {
  const { interviewMap: map, records, recordsTotal, n } = view;
  const interviews = view.mapUnit === "interviews";
  if (recordsTotal > records.length) return;
  const names = new Map(view.mapLabelAliases);
  const facts = [],
    caveats = [];
  if (!n)
    facts.push(
      interviews
        ? "There are no interviews in this selection."
        : "There are no included original passages in this selection.",
    );
  else if (map === "overlap") {
    // Pick each unordered pair once and keep the diagonal out of the ranking.
    const pairs = records.filter((r) => r.group < r.label);
    const high = Math.max(0, ...pairs.map((r) => r.n));
    const unit = interviews ? "interviews" : "passages";
    if (high) {
      const top = pairs.filter((r) => r.n === high);
      facts.push(
        pairCount(top[0], interviews, false, names) +
          (pairs.length === 1
            ? ""
            : top.length > 1
              ? ` Of the displayed label pairs, ${top.length} tied for the highest count.`
              : ` This pair appeared in more ${unit} than any other selected pair.`),
      );
    } else
      facts.push(
        "None of the " +
          n +
          (interviews
            ? " selected interview" + (n === 1 ? "" : "s")
            : " included original " + passages(n)) +
          " carried two of the selected labels together.",
      );
    if (interviews)
      caveats.push(
        "An interview counts once when both labels occur in it. They may appear in different passages.",
      );
  } else {
    const totals = new Map();
    for (const r of records)
      totals.set(r.group, (totals.get(r.group) || 0) + r.n);
    const high = Math.max(0, ...totals.values());
    if (!high)
      facts.push(
        "None of the selected labels appeared in the " +
          n +
          " included original " +
          passages(n) +
          ".",
      );
    else {
      const [theme] = [...totals].find(([, count]) => count === high);
      const cells = records.filter((r) => r.group === theme);
      const label = names.get(theme) ?? theme;
      facts.push(positionCount(cells, label, n));
      const occupied = cells.filter((r) => r.n);
      if (cells.length > 1) {
        const first = occupied[0],
          last = occupied.at(-1);
        const example =
          first === last
            ? position(first.start, first.end)
            : position(first.start, first.end) +
              " and " +
              position(last.start, last.end);
        facts.push(
          `The codes for ${quote(label)} appear in ${occupied.length} of ${cells.length} displayed sections, including ${example}.`,
        );
      }
    }
    caveats.push(
      "Positions follow the order of the imported passages. An export of highlights can leave out parts of the conversation.",
    );
  }
  return { facts, caveats };
}

export function interviewMapCounts(view, question, normalise) {
  const { records, interviewMap: map } = view;
  if (view.recordsTotal > records.length) return [];
  // A count about a different unit, or an unsupported exclusion, needs another view.
  // Match a complete code name first. "Access" must not be counted as a
  // separate requested code when the person asked only about "Digital access".
  let wording = normalise(question);
  const themes = [];
  const names = new Map(view.mapLabelAliases);
  const keys = new Map();
  for (const id of view.selectedLabels || []) {
    for (const display of [id, names.get(id) ?? id]) {
      const token = normalise(display);
      if (token.trim())
        keys.set(token, keys.has(token) && keys.get(token) !== id ? null : id);
    }
  }
  // An alias shared with a different original code is ambiguous.
  for (const token of [...keys.keys()].sort((a, b) => b.length - a.length)) {
    if (!wording.includes(token)) continue;
    const id = keys.get(token);
    if (id === null) return [];
    if (!themes.includes(id)) themes.push(id);
    wording = wording.replaceAll(token, " __label__ ");
  }
  const percentage = /\b(?:percentage|proportion|share|fraction)\b/i.test(
    wording,
  );
  const interviews = view.mapUnit === "interviews";
  const wrongUnit = interviews
    ? /\b(?:passages?|mentions?|quotations?|people|interviewees?|respondents?|participants?)\b/i
    : /\b(?:people|interviewees?|respondents?|participants?|interviews?)\b/i;
  if (
    wrongUnit.test(wording.replace(/\bin (?:this|the) interview\b/gi, "")) ||
    /\b(?:without|only|either|or|neither|never|not|before|after)\b/i.test(
      wording,
    ) ||
    /__label__.*\b(?:that|which|also)\b.*__label__/.test(wording)
  )
    return [];
  if (map === "overlap") {
    if (
      !themes.length ||
      themes.length > 2 ||
      (themes.length === 1 &&
        /\b(?:and|both|overlap|together)\b/i.test(wording))
    )
      return [];
    const target = records.find(
      (r) => r.group === themes[0] && r.label === (themes[1] || themes[0]),
    );
    return target ? [pairCount(target, interviews, percentage, names)] : [];
  }
  if (themes.length !== 1) return [];
  const cells = records.filter((r) => r.group === themes[0]);
  const displayName = names.get(themes[0]) ?? themes[0];
  const range = question.match(
    /\b(?:passages?|positions?)\s+(\d+)(?:\s*(?:[-–]|to|through)\s*(\d+))?\b/i,
  );
  if (!range) {
    if (
      /\b(?:first|last|start|end|beginning|early|earlier|later|middle|before|after|section|range|position)\b/i.test(
        question,
      )
    )
      return [];
    return [positionCount(cells, displayName, view.n, "", percentage)];
  }
  const start = Number(range[1]),
    end = Number(range[2] ?? range[1]);
  const included = cells.filter((r) => r.start >= start && r.end <= end);
  if (
    !included.length ||
    included[0].start !== start ||
    included.at(-1).end !== end
  )
    return [];
  return [
    positionCount(
      included,
      displayName,
      view.n,
      position(start, end),
      percentage,
    ),
  ];
}
