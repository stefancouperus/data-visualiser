// Older projects can contain quotations saved within earlier quotations.
// Leave an unanchored record visible on its own if its original text is missing.
export function transcriptIndex(passages) {
  const byId = new Map(passages.map((p) => [p.id, p]));
  const positions = new Map(),
    excerpts = new Map(),
    originals = [];
  for (const p of passages) {
    let original = p,
      start = 0;
    const seen = new Set();
    while (original.parent && !seen.has(original.id)) {
      seen.add(original.id);
      const parent = byId.get(original.parent);
      if (
        !parent ||
        parent.source !== original.source ||
        !Number.isInteger(original.start) ||
        original.start < 0 ||
        parent.text.slice(
          original.start,
          original.start + original.text.length,
        ) !== original.text
      )
        break;
      start += original.start;
      original = parent;
    }
    if (original === p) originals.push(p);
    else {
      if (!excerpts.has(original.id)) excerpts.set(original.id, []);
      excerpts.get(original.id).push({ p, start });
    }
    positions.set(p.id, { original, start });
  }
  const numbers = new Map();
  const counts = new Map();
  for (const p of originals) {
    const number = (counts.get(p.source) || 0) + 1;
    numbers.set(p.id, number);
    counts.set(p.source, number);
  }
  for (const [id, position] of positions)
    numbers.set(id, numbers.get(position.original.id));
  return { originals, positions, excerpts, numbers };
}

// Fold quotations into their editable reader section. A quotation adds a theme but
// does not certify that the whole passage has been reviewed. Retain the stored
// records and their offsets for editing and for opening the exact quotation.
export function passageUnits(passages) {
  if (!passages.some((p) => p.parent)) return passages;
  const { originals, excerpts } = transcriptIndex(passages);
  return originals.map((original) => {
    const quotations = excerpts.get(original.id);
    if (!quotations) return original;
    const codes = new Set(original.codes);
    for (const { p } of quotations) for (const code of p.codes) codes.add(code);
    return { ...original, codes: [...codes] };
  });
}

// Long turns can have several addressable sections in the reader. A change in
// the reader's pagination must not change theme counts or create extra answers.
export function originalPassages(passages) {
  const sections = passageUnits(passages);
  if (!sections.some((p) => p.turnId)) return sections;
  const groups = new Map();
  for (const p of sections) {
    const id = JSON.stringify([p.source, p.turnId || p.id]);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(p);
  }
  return [...groups.values()].map((parts) => {
    if (parts.length === 1) return parts[0];
    return {
      ...parts[0],
      text: parts
        .map((p, i) => {
          const consecutive =
            !i ||
            (Number.isInteger(p.turnSection) &&
              p.turnSection === parts[i - 1].turnSection + 1);
          return (consecutive ? "" : " … ") + p.text;
        })
        .join(""),
      codes: [...new Set(parts.flatMap((p) => p.codes))],
      reviewed: parts.every((p) => p.reviewed),
      sectionIds: parts.map((p) => p.id),
    };
  });
}

export function matchesExcerpt(p, view) {
  return (
    (!view.x || p.codes.includes(view.x)) &&
    (!view.query || p.text.toLowerCase().includes(view.query.toLowerCase()))
  );
}
