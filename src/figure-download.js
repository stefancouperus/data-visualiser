import { esc, figure } from "./chart.js";
import { askForm, get } from "./ui.js";

const ns = "http://www.w3.org/2000/svg";

// The renderer visits each independently drawn panel in display order. Skipping
// a panel changes only the layout: the original data, scales and legends remain.
function preparedFigure({ analysis, view, width }, selection, total) {
  const panels = [];
  function finish(bottom) {
    if (panels.length) panels[panels.length - 1].bottom = bottom;
  }
  const svg = figure(analysis, view, {
    width,
    sections: {
      show(label, baseline) {
        const top = Math.max(0, baseline - 17);
        finish(top);
        const index = panels.length;
        panels.push({ label, top });
        return !selection || selection.has(index);
      },
      finish,
      scope: selection
        ? `Showing ${selection.size} of ${total} visuals. Counts and percentages use the original analysis.`
        : "",
    },
  });
  return { svg, panels };
}

// The clickable thumbnails share a single original drawing per view. This keeps
// long questionnaires light and preserves each panel's colour, axes and marks.
function chooserMarkup(figures) {
  const grid = figures
    .map(({ svg, panels }, side) => {
      const width = Number(svg.getAttribute("width"));
      const heading =
        figures.length > 1
          ? `<h3>${side === 0 ? "Left" : "Right"} view</h3>`
          : "";
      const cards = panels
        .map(({ label, top, bottom }, index) => {
          const height = Math.min(Math.max(32, bottom - top), width * 0.6);
          return `<label class="export-section-card">
        <svg aria-hidden="true" focusable="false" viewBox="0 ${top} ${width} ${height}"><use href="#download-drawing-${side}"></use></svg>
        <span><input type="checkbox" data-export-section="${index}" data-side="${side}"> ${esc(label)}</span>
      </label>`;
        })
        .join("");
      return heading + `<div class="export-section-grid">${cards}</div>`;
    })
    .join("");
  return `<p>Click the visuals you want to include. They will appear in one image, in the order shown.</p>
    <div class="action-row export-section-actions"><button type="button" class="plain" id="toggle-export-sections">Select all</button><small id="export-section-count" role="status">0 selected</small></div>
    ${grid}<svg id="export-section-drawings" width="0" height="0" aria-hidden="true" focusable="false"><defs></defs></svg>`;
}

export async function chooseFigureDownload(requests, copying = false) {
  const specs = requests.map((r) => ({ ...r, view: structuredClone(r.view) }));
  const figures = specs.map((spec) => preparedFigure(spec));
  if (figures.every((f) => f.panels.length < 2))
    return figures.map((f) => f.svg);
  for (const f of figures) {
    if (!f.panels.length)
      f.panels.push({
        label: f.svg.getAttribute("aria-label") || "Figure",
        top: 0,
        bottom: Number(f.svg.getAttribute("height")),
      });
  }
  const read = () => {
    const selected = figures.map(() => new Set());
    for (const box of get("modalform").querySelectorAll(
      "[data-export-section]:checked",
    ))
      selected[Number(box.dataset.side)].add(Number(box.dataset.exportSection));
    return selected;
  };
  const answer = askForm(
    copying ? "Choose visuals to copy" : "Choose visuals to download",
    chooserMarkup(figures),
    read,
    copying ? "Copy selection" : "Download selection",
  );
  const form = get("modalform");
  const defs = get("export-section-drawings").querySelector("defs");
  figures.forEach(({ svg }, i) => {
    const g = document.createElementNS(ns, "g");
    g.id = "download-drawing-" + i;
    // The full-size original is detached again when the dialog is cleared.
    g.append(svg);
    defs.append(g);
  });
  const boxes = [...form.querySelectorAll("[data-export-section]")];
  const toggle = get("toggle-export-sections");
  const accept = form.querySelector('[type="submit"]');
  function update() {
    const n = boxes.filter((box) => box.checked).length;
    accept.disabled = !n;
    toggle.textContent = n === boxes.length ? "Clear selection" : "Select all";
    get("export-section-count").textContent = n + " selected";
  }
  form.addEventListener("change", update);
  toggle.onclick = () => {
    const all = !boxes.every((box) => box.checked);
    for (const box of boxes) box.checked = all;
    update();
  };
  update();
  const selections = await answer;
  defs.replaceChildren();
  if (!selections) return;
  return figures.flatMap(({ svg, panels }, i) => {
    const chosen = selections[i];
    if (!chosen.size) return [];
    return chosen.size === panels.length
      ? [svg]
      : [preparedFigure(specs[i], chosen, panels.length).svg];
  });
}
