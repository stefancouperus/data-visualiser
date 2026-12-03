import { esc, figure } from "./chart.js";
import { positionFigureEditor } from "./figure-editor-position.js";
import "./figure-editor.css";
import { get, modal } from "./ui.js";
import {
  answerGroupScope,
  figureNote,
  figurePresentation,
  figureScope,
  selectedPanelsNote,
} from "./figure-edits.js";

export function editFigure(analysis, view, { analyse, apply }) {
  const { edits, dimensions, named, field, order } = figurePresentation(
    analysis,
    view,
    true,
  );
  // Discover the notes the chosen renderer actually prints, including notes
  // specific to one panel. The same renderer supplies the first live preview.
  const collected = new Map();
  let panels = 0;
  const firstPreview = figure(
    { ...analysis, title: view.title || analysis.title },
    view,
    {
      collectNote: (entry) => collected.set(entry.key, entry),
      sections: {
        show: () => {
          panels++;
          return true;
        },
      },
    },
  );
  if (panels > 1)
    collected.set("selectedExport", {
      key: "selectedExport",
      label: "Note when exporting selected panels",
      original: selectedPanelsNote,
      value: figureNote(edits, "selectedExport", selectedPanelsNote),
    });
  const notes = [...collected.values()];
  const noteControl = ({ key, label, value }, i) => {
    const hint =
      key === "selectedExport"
        ? "<small>Appears on a partial download. Use {selected} and {total} to include the panel counts.</small>"
        : "";
    return `<div class="figure-note-edit"><label for="fig-note-${i}">${esc(label)}</label><button type="button" class="plain" data-remove-note="${i}" aria-label="Remove ${esc(label)}">Remove</button>
      <textarea id="fig-note-${i}" rows="2" placeholder="Leave blank to hide this note">${esc(value)}</textarea>${hint}</div>`;
  };
  const primary = new Set(["intro", "footer", "empty", "interval"]);
  const primaryNotes = notes
    .map((entry, i) => (primary.has(entry.key) ? noteControl(entry, i) : ""))
    .join("");
  const secondaryNotes = notes
    .map((entry, i) => (primary.has(entry.key) ? "" : noteControl(entry, i)))
    .join("");
  const axes =
    ["scatter", "line", "model", "hist", "cumulative", "profile"].includes(
      view.chart,
    ) || !!analysis.matrixAxes;
  const fields = [
    [
      "title",
      "Figure title",
      analysis.title,
      field("title", view.title || analysis.title),
    ],
    ["annotation", "Caption or annotation", "", view.annotation || ""],
    ...(axes
      ? [
          [
            "axisX",
            "Horizontal axis label",
            analysis.matrixAxes?.[1] || analysis.x || "",
          ],
          [
            "axisY",
            "Vertical axis label",
            analysis.matrixAxes?.[0] || analysis.y || analysis.histogramAxisUnit || analysis.unit || "",
          ],
        ]
      : []),
    ...(analysis.unit
      ? [["unit", "Unit shown below the visual", analysis.unit]]
      : []),
    ...(view.chart === "table" && !["patterns", "words"].includes(view.task)
      ? [
          [
            "tableHeading",
            "Table heading",
            "Group  /  category                               Value",
          ],
        ]
      : []),
  ];
  let reset = false;
  const drafts = dimensions.map((dim) => ({
    ...dim,
    ordered: [...order(dim.key, dim.keys)],
    names: new Map(dim.keys.map((key) => [key, named(dim.key, key)])),
    values:
      dim.key === "labels" &&
      dim.keys.length === analysis.records?.length &&
      analysis.records.every(
        (r) => Number.isFinite(r.value) && !r.undefinedShare,
      )
        ? new Map(analysis.records.map((r) => [r.label, r.value]))
        : null,
  }));
  const section = (
    d,
    i,
  ) => `<fieldset class="figure-label-edit"><legend>${esc(d.title)}</legend>
    <label>Choose a label<select data-edit-choice="${i}"></select></label>
    <label>Display this label as<input data-edit-name="${i}" maxlength="250"></label>
    ${d.reorder ? `<div class="action-row"><button type="button" data-move="-1">Move up</button><button type="button" data-move="1">Move down</button><button type="button" class="plain" data-sort>Sort A–Z</button>${d.values ? '<button type="button" class="plain" data-rank>Highest first</button>' : ""}</div><small data-position aria-live="polite"></small>` : ""}
    </fieldset>`;
  function readDraft() {
    const next = {
      scope: figureScope(view),
      ...(analysis.answerGroupings?.length && { answerGroupScope: answerGroupScope(analysis) }),
      text: reset ? {} : { ...edits.text },
      dimensions: {},
    };
    const nextNotes = reset ? {} : { ...edits.notes };
    notes.forEach(({ key, original, basis }, i) => {
      const value = get("fig-note-" + i).value.trim();
      if (value !== original) nextNotes[key] = { original, value, basis };
      else delete nextNotes[key];
    });
    if (Object.keys(nextNotes).length) next.notes = nextNotes;
    for (const [key, , fallback] of fields) {
      if (key === "title" || key === "annotation") continue;
      const value = get("fig-" + key).value.trim();
      let target = key;
      if (key === "axisY" && view.chart === "profile") {
        target = "profileAxisY";
        delete next.text[key];
      } else if (key === "axisY" && analysis.groupedHistogram && analysis.histogramAxisUnit !== analysis.unit) {
        target = "histogramDensityAxis";
      }
      if (value !== fallback) next.text[target] = value;
      else delete next.text[target];
    }
    for (const { key, title, keys, ordered, names, reorder } of drafts) {
      const previous = (!reset && edits.dimensions?.[key]) || {};
      const visible = new Set(keys);
      const labels = new Map(
        (previous.names || []).filter(([id]) => !visible.has(id)),
      );
      const seen = new Set();
      for (const id of keys) {
        const name = names.get(id)?.trim() || id;
        if (seen.has(name))
          throw Error("Give each label a distinct name in " + title + ".");
        seen.add(name);
        if (name !== id) labels.set(id, name);
      }
      // Keep names and positions of categories omitted by an active filter.
      const oldOrder = Array.isArray(previous.order) ? previous.order : [];
      const requested = [...ordered];
      const fullOrder = oldOrder
        .map((id) => (visible.has(id) ? requested.shift() : id))
        .concat(requested);
      const hasOrder =
        reorder &&
        (oldOrder.length || ordered.some((key, i) => key !== keys[i]));
      if (labels.size || hasOrder || (!reorder && oldOrder.length))
        next.dimensions[key] = {
          names: [...labels],
          order: hasOrder ? fullOrder : oldOrder,
        };
    }
    for (const [key, value] of Object.entries(
      (!reset && edits.dimensions) || {},
    ))
      if (!dimensions.some((d) => d.key === key)) next.dimensions[key] = value;
    const title = get("fig-title").value.trim();
    if (title) delete next.text.title;
    else next.text.title = "";
    return {
      title: title === analysis.title ? "" : title,
      annotation: get("fig-annotation").value.trim(),
      figureEdits: next,
    };
  }
  modal(
    "Edit visual",
    fields
      .map(
        ([key, label, fallback, value]) =>
          `<label>${esc(label)}<input id="fig-${key}" maxlength="${key === "annotation" ? 1000 : 300}" value="${esc(value ?? field(key, fallback))}"></label>`,
      )
      .join("") +
      primaryNotes +
      (secondaryNotes
        ? `<details class="figure-labels"><summary>Panel and export notes</summary>${secondaryNotes}</details>`
        : "") +
      (dimensions.length
        ? `<details class="figure-labels"><summary>Edit labels and order</summary>${drafts.map(section).join("")}</details>`
        : "") +
      (["line", "scatter", "hist", "model", "cumulative"].includes(view.chart)
        ? "<p><small>Numerical and date axes follow their scale. You can change their titles.</small></p>"
        : "") +
      '<p><small>Leave a heading or note blank to hide it. You can still check the original responses and counts under Check the evidence.</small></p><button type="button" id="fig-reset" class="plain">Restore original text and order</button>',
    () => apply(readDraft()),
    "Apply to visual",
  );
  const dialog = get("dialog");
  const form = get("modalform");
  form.classList.add("figure-edit-controls");
  const heading = document.createElement("header");
  heading.className = "figure-edit-handle";
  form.prepend(heading);
  const title = get("dialog-title");
  const move = document.createElement("button");
  move.type = "button";
  move.className = "plain figure-move";
  move.setAttribute("aria-label", "Move editor");
  move.setAttribute(
    "aria-description",
    "Press an arrow key to move the editor or Enter to switch sides.",
  );
  move.title =
    "Drag the heading or use the arrow keys to move. Click to switch sides.";
  move.innerHTML =
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 2v20M2 12h20m-14-6 4-4 4 4m-8 12 4 4 4-4M6 8l-4 4 4 4m12-8 4 4-4 4"/></svg> Move';
  heading.append(title, move);
  get("closeDialog").textContent = "Cancel";
  const canvas = document.createElement("section");
  canvas.className = "figure-edit-canvas";
  canvas.setAttribute("aria-label", "Live figure preview");
  canvas.tabIndex = 0;
  canvas.innerHTML = "<h3>Live preview</h3>";
  dialog.prepend(canvas);
  const plot = document.createElement("div");
  plot.className = "figure-edit-plot";
  canvas.append(plot);
  const releasePosition = positionFigureEditor(
    dialog,
    form,
    canvas,
    heading,
    move,
  );
  move.focus({ preventScroll: true });

  // Reuse the calculated observations while typing a title, caption or axis label.
  // Changing category names can also change the filter note or model reference.
  let base = analysis;
  let previousDimensions = JSON.stringify(edits.dimensions || {});
  let timer;
  function refresh() {
    clearTimeout(timer);
    if (!dialog.open || !form.isConnected) return;
    try {
      const draft = readDraft();
      const next = { ...view, ...draft };
      const dimensionsKey = JSON.stringify(draft.figureEdits.dimensions);
      if (dimensionsKey !== previousDimensions) {
        base = analyse({ ...next, title: "" });
        previousDimensions = dimensionsKey;
      }
      plot.replaceChildren(
        figure({ ...base, title: draft.title || base.title }, next),
      );
      form.querySelector("#formerror").textContent = "";
    } catch (error) {
      // Retain the last valid preview while a label is temporarily ambiguous.
      form.querySelector("#formerror").textContent = error.message;
    }
  }
  function schedulePreview() {
    clearTimeout(timer);
    timer = setTimeout(refresh, 80);
  }
  form.addEventListener("input", schedulePreview);
  for (const button of form.querySelectorAll("[data-remove-note]")) {
    button.onclick = () => {
      const input = get("fig-note-" + button.dataset.removeNote);
      input.value = "";
      input.focus();
      refresh();
    };
  }
  const finish = () => {
    if (dialog.open && form.isConnected) return;
    clearTimeout(timer);
    releasePosition();
    dialog.removeEventListener("close", finish);
  };
  dialog.addEventListener("close", finish);
  const resetLabels = [];
  for (const [i, d] of drafts.entries()) {
    const select = document.querySelector(`[data-edit-choice="${i}"]`);
    const input = document.querySelector(`[data-edit-name="${i}"]`);
    const group = select.closest("fieldset");
    let current = d.ordered[0];
    const update = () => {
      select.replaceChildren(
        ...d.ordered.map((key) => new Option(d.names.get(key) || key, key)),
      );
      select.value = current;
      input.value = d.names.get(current) || current;
      if (!d.reorder) return;
      const at = d.ordered.indexOf(current);
      group.querySelector('[data-move="-1"]').disabled = !at;
      group.querySelector('[data-move="1"]').disabled =
        at === d.ordered.length - 1;
      group.querySelector("[data-position]").textContent =
        "Position " + (at + 1) + " of " + d.ordered.length;
    };
    select.onchange = () => {
      current = select.value;
      update();
    };
    input.oninput = () => {
      d.names.set(current, input.value);
      select.selectedOptions[0].textContent = input.value || current;
    };
    for (const btn of group.querySelectorAll("[data-move]"))
      btn.onclick = () => {
        const at = d.ordered.indexOf(current),
          dest = at + Number(btn.dataset.move);
        if (dest < 0 || dest >= d.ordered.length) return;
        d.ordered.splice(dest, 0, d.ordered.splice(at, 1)[0]);
        update();
        refresh();
      };
    if (d.reorder)
      group.querySelector("[data-sort]").onclick = () => {
        d.ordered.sort((a, b) =>
          (d.names.get(a) || a).localeCompare(d.names.get(b) || b, undefined, {
            numeric: true,
          }),
        );
        update();
        refresh();
      };
    const rankButton = group.querySelector("[data-rank]");
    if (rankButton)
      rankButton.onclick = () => {
        d.ordered.sort((a, b) => d.values.get(b) - d.values.get(a));
        update();
        refresh();
      };
    resetLabels.push(() => {
      d.ordered = [...d.keys];
      d.names = new Map(d.keys.map((key) => [key, key]));
      current = d.ordered[0];
      update();
    });
    update();
  }
  get("fig-reset").onclick = () => {
    reset = true;
    for (const [key, , fallback] of fields) get("fig-" + key).value = fallback;
    notes.forEach(({ original }, i) => {
      get("fig-note-" + i).value = original;
    });
    for (const restore of resetLabels) restore();
    refresh();
  };
  plot.replaceChildren(firstPreview);
  // The live preview is provisional until the student applies it.
  const draftSignature = () => {
    try {
      return JSON.stringify(readDraft());
    } catch {
      return null;
    }
  };
  const initialDraft = draftSignature();
  form.hasUnappliedFigureEdits = () => draftSignature() !== initialDraft;
}
