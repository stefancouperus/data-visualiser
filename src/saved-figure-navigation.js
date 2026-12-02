// A history entry identifies a named figure. The saved project owns its latest
// appearance; visiting an older browser entry must never restore stale edits.
export function savedFigureTarget(project, key) {
  const match = /^(visual|comparison):(\d+)(?::([01]))?$/.exec(key || "");
  if (!match) return;
  const [, kind, index, side] = match;
  const single = kind === "visual";
  const item = (single ? project.savedVisuals : project.saved)?.[index];
  if (
    !item ||
    item.dataset !== project.active ||
    (single && side !== undefined)
  )
    return;
  const views = single
    ? [item.view]
    : side === undefined
      ? item.views
      : [item.views[Number(side)]];
  const name =
    side === undefined
      ? item.name
      : item.name + (side === "0" ? " · First figure" : " · Second figure");
  return { key, name, views, linked: item.linked };
}

export function displayedSavedFigure(project, pair) {
  const target = savedFigureTarget(project, project.namedFigure);
  return target &&
    target.views.length === (pair ? 2 : 1) &&
    target.views.every(
      (view, i) => JSON.stringify(view) === JSON.stringify(project.views[i]),
    )
    ? target
    : undefined;
}

export function openNamedFigure(project, target) {
  project.namedFigure = target.key;
  for (const [i, view] of target.views.entries())
    project.views[i] = structuredClone(view);
  if (target.views.length === 2) {
    project.comparisonStarted = true;
    project.linked = target.linked;
  }
}

export function hasFigureAppearance(view) {
  const line = view.lineAppearance;
  const edits = view.figureEdits;
  return !!(
    view.title ||
    view.annotation ||
    view.highlight ||
    (view.answerGroups && Object.keys(view.answerGroups).length) ||
    (view.style && view.style !== "workshop") ||
    (view.palette && view.palette !== "colour") ||
    (line &&
      ((line.colour && line.colour !== "palette") ||
        (line.pattern && line.pattern !== "solid") ||
        (line.symbol && line.symbol !== "style") ||
        line.overrides?.length)) ||
    [edits?.text, edits?.notes, edits?.dimensions].some(
      (part) => part && Object.keys(part).length,
    )
  );
}

// Keep one identifiable working draft when opening another figure would replace
// it. An explicit Save visual remains an independent snapshot.
export function keepWorkingFigures(project) {
  const pair = project.figurePanels === "both";
  if (displayedSavedFigure(project, pair)) return [];
  const kept = [];
  const dataset = project.datasets.find((item) => item.id === project.active);
  for (const view of project.views.slice(0, pair ? 2 : 1)) {
    if (!view.workingFigureId && !hasFigureAppearance(view)) continue;
    const stored = project.savedVisuals.filter(
      (entry) => entry.dataset === project.active,
    );
    const signature = JSON.stringify(view);
    const sameView = (v) => JSON.stringify(v) === signature;
    const entry =
      view.workingFigureId &&
      stored.find((entry) => entry.preservedDraft === view.workingFigureId);
    if (
      entry
        ? sameView(entry.view)
        : stored.some((entry) => sameView(entry.view)) ||
          project.saved.some(
            (item) =>
              item.dataset === project.active && item.views.some(sameView),
          )
    )
      continue;
    const id = (view.workingFigureId ||= crypto.randomUUID());
    const subject =
      dataset.fields?.find((f) => f.id === view.x)?.label ||
      view.items?.join(", ") ||
      view.x;
    const name =
      view.title || ["Working figure", subject].filter(Boolean).join(" · ");
    if (entry) {
      entry.view = structuredClone(view);
      entry.name = name;
    } else
      project.savedVisuals.push({
        dataset: project.active,
        name,
        view: structuredClone(view),
        preservedDraft: id,
      });
    kept.push(name);
  }
  return kept;
}

export function restoreWorkingFigures(project, keys) {
  if (typeof keys !== "string") return;
  for (const [i, key] of keys.split("|").slice(0, 2).entries()) {
    if (
      !key ||
      (project.views[i]?.workingFigureId === key && !project.namedFigure)
    )
      continue;
    const matching = project.savedVisuals.filter(
      (entry) =>
        entry.dataset === project.active && entry.view.workingFigureId === key,
    );
    const saved =
      matching.find((entry) => entry.preservedDraft === key) || matching.at(-1);
    const view =
      saved?.view ||
      project.saved
        .filter((item) => item.dataset === project.active)
        .flatMap((item) => item.views)
        .find((candidate) => candidate.workingFigureId === key);
    if (view) {
      project.views[i] = structuredClone(view);
      delete project.namedFigure;
    }
  }
}
