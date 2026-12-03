import { esc } from "./chart.js";
import {
  activeAnswerGroups,
  answerGroupingFields,
  sharesAnswerAxis,
  splitQuestion,
  usesOriginalAnswers,
  validatedAnswerGroups,
} from "./answer-option-groups.js";
import { optionLevels } from "./survey-answers.js";
import { answerGroupShortcut } from "./survey-ordinal.js";
import { button, get, modal, opts } from "./ui.js";

function sameOptions(fields) {
  const scale = JSON.stringify(optionLevels(fields[0]));
  return fields.every((field) => JSON.stringify(optionLevels(field)) === scale);
}

function editableFields(d, v) {
  const eligible = answerGroupingFields(d, v);
  const split = eligible.filter((field) => field.id === splitQuestion(v));
  const fields = eligible.filter((field) => field.id !== splitQuestion(v));
  // Some multi-question charts share one answer axis. Edit its scale for every
  // question together, and only when their original options match.
  if (
    sharesAnswerAxis(v) &&
    (fields.length < 2 ||
      fields.length !== v.items?.length ||
      !sameOptions(fields))
  )
    return split;
  return [...fields, ...split];
}

export function answerGroupControl(d, v, panel = 0) {
  const attr = 'data-i="' + panel + '"';
  if (usesOriginalAnswers(d, v)) {
    const back = ["one", "two", "group"].includes(v.task)
      ? button("charttype", "Show combined answers", "", attr + ' data-chart="bars"')
      : "";
    const message = v.chart === "hist"
      ? "Each histogram bar needs one continuous range. This histogram shows the original scores. You can see your combinations in a bar chart."
      : "This view uses original scores for its calculations. Your combinations are saved.";
    return '<div class="answer-group-control"><small>' + message + "</small>" + back + "</div>";
  }
  const fields = editableFields(d, v);
  if (v.chart === "hist" && v.task === "one" && !fields.length)
    return "<small>You need at least two distinct answers to edit the categories.</small>";
  if (!fields.length) return "";
  const control = (label, extra = "") =>
    button("edit-answer-groups", label, "", attr + " " + extra);
  const grouped = fields
    .map((field) => ({
      field,
      groups: activeAnswerGroups(d, v, field.id),
    }))
    .filter((item) => item.groups.length);
  if (!grouped.length)
    return (
      '<div class="answer-group-control">' +
      control("Combine answer options") +
      "</div>"
    );
  const { field, groups } = grouped[0];
  const before = optionLevels(field).length;
  const after =
    before - groups.reduce((n, group) => n + group.options.length - 1, 0);
  const questionCount = (v.task === "patterns" ? v.items.length : 1) + (splitQuestion(v) ? 1 : 0);
  const renamed = groups.filter((group) => group.options.length === 1).length;
  const changes = [];
  if (before !== after) changes.push(`${before} answer options shown as ${after}`);
  if (renamed) changes.push(`${renamed} ${renamed === 1 ? "answer" : "answers"} renamed`);
  const status = questionCount === 1
    ? changes.join(" · ")
    : `Answer options edited for ${grouped.length} of ${questionCount} questions`;
  return `<div class="answer-group-control is-grouped"><span>${status}</span>
    ${control("Edit", 'aria-label="Edit answer groups"')}
    ${button("undo-answer-groups", "Undo", "plain", attr + ' aria-label="Undo answer grouping"')}
  </div>`;
}

export function undoAnswerGroups(d, v, apply) {
  const next = new Map(Object.entries(v.answerGroups || {}));
  for (const field of editableFields(d, v)) next.delete(field.id);
  apply(Object.fromEntries(next));
}

export function editAnswerGroups(d, v, apply) {
  const fields = editableFields(d, v);
  if (!fields.length) return;
  const panel = document.activeElement?.closest("[data-panel]")?.dataset.panel;
  const draft = new Map(Object.entries(v.answerGroups || {}));
  // Hide stale definitions from a re-labelled questionnaire; core validation
  // uses the same rule for displaying the figure.
  for (const f of fields) draft.set(f.id, activeAnswerGroups(d, v, f.id));
  const committedDraft = () =>
    JSON.stringify([...draft].filter(([, groups]) => groups?.length));
  const initialDraft = committedDraft();
  const split = fields.filter((f) => f.id === splitQuestion(v));
  const outcomes = fields.filter((f) => f.id !== splitQuestion(v));
  const all = outcomes.length > 1 && sameOptions(outcomes);
  const targets = [
    ...(all ? [outcomes] : []),
    ...(sharesAnswerAxis(v) ? [] : outcomes.map((f) => [f])),
    ...split.map((f) => [f]),
  ];
  const existing = targets.findIndex((chosen) =>
    draft.get(chosen[0].id)?.length && chosen.every((f) =>
      JSON.stringify(draft.get(f.id)) === JSON.stringify(draft.get(chosen[0].id)),
    ),
  );
  let selection = Math.max(0, existing);
  let editing = -1;
  const targetsNow = () => targets[selection];
  const groupsNow = () => {
    const chosen = targetsNow();
    const groups = draft.get(chosen[0].id);
    return chosen.every(
      (f) => JSON.stringify(draft.get(f.id)) === JSON.stringify(groups),
    )
      ? groups
      : [];
  };
  function write(groups) {
    for (const field of targetsNow())
      draft.set(field.id, validatedAnswerGroups(field, groups));
    editing = -1;
  }

  const collective =
    outcomes.length === v.items?.length
      ? "All selected questions"
      : "All eligible questions (" + outcomes.length + ")";
  const targetNames = targets.map((chosen, i) => [
    String(i),
    chosen.length > 1 ? collective : chosen[0].label +
      (chosen[0].id === splitQuestion(v) ? " (groups)" : ""),
  ]);
  const scope =
    targets.length > 1
      ? '<label for="ag-target">Apply to</label><select id="ag-target">' +
        opts(targetNames, String(selection)) +
        "</select>"
      : '<p class="ag-question">' + esc(targetNames[0][1]) + "</p>";
  const questions = all
    ? '<details id="ag-questions"><summary>Questions included (' +
      outcomes.length +
      ")</summary><ul>" +
      outcomes.map((f) => "<li>" + esc(f.label) + "</li>").join("") +
      "</ul></details>"
    : "";
  modal(
    "Combine answer options",
    '<p>Your changes follow each question across charts. Original responses and previously saved figures stay unchanged.</p>' +
      scope + questions +
      (v.chart === "hist"
        ? "<p>Combine neighbouring scores to make one histogram bar. If you skip a score between them, the figure switches to a bar chart.</p>"
        : "") +
      '<div id="ag-editor"></div>',
    () => {
      collect();
      apply(
        Object.fromEntries([...draft].filter(([, groups]) => groups?.length)),
      );
    },
    "Apply combinations",
  );
  get("closeDialog").textContent = "Cancel";
  const form = get("modalform");
  function hasPendingInput() {
    const name = get("ag-name");
    return (
      !!name &&
      (name.value !== name.defaultValue ||
        [...form.querySelectorAll(".ag-checks input")].some(
          (box) => box.checked !== box.defaultChecked,
        ))
    );
  }
  form.hasUnappliedFigureEdits = () =>
    committedDraft() !== initialDraft || hasPendingInput();
  get("dialog").addEventListener(
    "close",
    () => {
      // Applying redraws the chart and replaces the button that opened us.
      if (
        panel != null &&
        !get("dialog").open &&
        (document.activeElement === document.body ||
          form.contains(document.activeElement))
      ) {
        document
          .querySelector(
            `[data-panel="${panel}"] [data-act="edit-answer-groups"]`,
          )
          ?.focus({ preventScroll: true });
      }
    },
    { once: true },
  );

  function collect() {
    const name = get("ag-name")?.value.trim() || "";
    const levels = optionLevels(targetsNow()[0]);
    const options = Array.from(
      get("ag-editor").querySelectorAll('input[type="checkbox"]:checked'),
      (node) => levels[Number(node.value)],
    );
    if (!name && editing < 0 &&
        (!options.length || form.querySelectorAll(".ag-checks input").length === 1))
      return false;
    const groups = groupsNow().filter((_, i) => i !== editing);
    write([...groups, { label: name, options }]);
    return true;
  }

  function draw() {
    get("formerror").textContent = "";
    const field = targetsNow()[0];
    const groups = groupsNow();
    const current = groups[editing];
    const levels = optionLevels(field);
    const used = new Set(
      groups.filter((_, i) => i !== editing).flatMap((g) => g.options),
    );
    const remaining = levels.filter((value) => !used.has(value));
    const preset = !groups.length && answerGroupShortcut(levels);
    if (get("ag-questions"))
      get("ag-questions").hidden = targetsNow().length === 1;
    let presetButton = "";
    if (preset) {
      const fewer = preset.groups.reduce((n, g) => n + g.options.length - 1, 0);
      const name =
        levels.length - fewer === 3
          ? "Use three categories"
          : "Combine " + preset.family + " levels";
      const hint = preset.groups.map((g) => g.options.join(" + ")).join(" · ");
      presetButton = `<button type="button" data-ag-preset title="${esc(hint)}">${esc(name)}</button>`;
    }
    const listing = groups
      .map((group, i) => {
        const undo = group.options.length === 1 ? "Restore" : "Separate";
        return `<li>
      <div><strong>${esc(group.label)}</strong><small>${esc(group.options.join(" + "))}</small></div>
      <div><button type="button" class="plain" data-ag-edit="${i}" aria-label="Change ${esc(group.label)}">Change</button>
      <button type="button" class="plain" data-ag-remove="${i}" aria-label="${undo} ${esc(group.label)}">${undo}</button></div>
    </li>`;
      })
      .join("");
    const checkboxes = levels
      .map((value, i) =>
        used.has(value)
          ? ""
          : `<label class="tick"><input type="checkbox" value="${i}" ${current?.options.includes(value) ? "checked" : ""}><span>${esc(value)}</span></label>`,
      )
      .join("");
    const instruction = remaining.length === 1
      ? "Rename this answer"
      : levels.length === 2
        ? "Select one answer to rename it"
        : "Select one answer to rename it or several to combine them";
    const editor =
      remaining.length
        ? `
      <fieldset class="ag-options"><legend>${instruction}</legend>
        <div class="ag-checks">${checkboxes}</div>
        <label>Name for these answers<input id="ag-name" value="${esc(current?.label || "")}" placeholder="Name to show in the figure"></label>
        ${remaining.length > 1 ? '<button type="button" class="plain" data-ag-add>Add another combination</button>' : ""}
      </fieldset>`
        : "";
    get("ag-editor").innerHTML =
      presetButton +
      (listing
        ? `<ul class="ag-groups" aria-label="Edited answers">${listing}</ul>`
        : "") +
      editor +
      (remaining.length === 1 && !current
        ? "<small>Leave the name blank to keep the original wording.</small>"
        : "<small>Other answer options keep their original wording.</small>");
  }

  get("ag-editor").onclick = (event) => {
    const target = event.target.closest("button");
    if (!target) return;
    try {
      if (target.hasAttribute("data-ag-preset")) {
        write(answerGroupShortcut(optionLevels(targetsNow()[0])).groups);
      } else if (target.hasAttribute("data-ag-add")) {
        if (!collect())
          throw Error(
            "Choose one or more answers and enter a name first.",
          );
      } else if (
        target.hasAttribute("data-ag-edit") ||
        target.hasAttribute("data-ag-remove")
      ) {
        const change = target.hasAttribute("data-ag-edit");
        const index = Number(
          change ? target.dataset.agEdit : target.dataset.agRemove,
        );
        const selected = groupsNow()[index];
        if (index === editing && change) {
          get("ag-name")?.focus();
          return;
        }
        // Keep work on the previous group before replacing its inputs.
        // Collecting can change the order when its first option changes.
        if (index !== editing && hasPendingInput()) collect();
        if (change)
          editing = groupsNow().findIndex((g) => g.label === selected.label);
        else write(groupsNow().filter((g) => g.label !== selected.label));
      } else return;
      draw();
      if (target.hasAttribute("data-ag-edit")) get("ag-name")?.focus();
      else if (target.hasAttribute("data-ag-add"))
        form.querySelector(".ag-checks input, [type=submit]")?.focus();
      else
        form
          .querySelector("[data-ag-edit], .ag-checks input, [type=submit]")
          ?.focus();
    } catch (error) {
      get("formerror").textContent = error.message;
    }
  };
  get("ag-editor").oninput = (event) => {
    if (event.target.id === "ag-name" && editing < 0) {
      const boxes = form.querySelectorAll(".ag-checks input");
      if (boxes.length === 1) boxes[0].checked = !!event.target.value.trim();
    }
    const preset = form.querySelector("[data-ag-preset]");
    if (preset) preset.disabled = hasPendingInput();
  };
  if (get("ag-target"))
    get("ag-target").onchange = (event) => {
      try {
        collect();
        selection = Number(event.target.value);
        editing = -1;
        draw();
      } catch (error) {
        event.target.value = String(selection);
        get("formerror").textContent = error.message;
      }
    };
  draw();
  form
    .querySelector(
      "#ag-target, [data-ag-preset], [data-ag-edit], .ag-checks input, [type=submit]",
    )
    ?.focus();
}
