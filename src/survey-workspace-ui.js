import { hasAnswer } from "./survey-answers.js";
import { esc } from "./chart.js";
import { button as b, opts } from "./ui.js";
import { surveyFields } from "./survey-workspace.js";

import { suggestedSurveyRoles, surveyRoles } from "./variable-roles.js";

function roleChip([id, name, help]) {
  return `<span class="role-chip" data-role="${id}" title="${esc(help)}">${name}</span>`;
}

function fieldRoles(field) {
  return surveyRoles.filter(([id]) => field.roles?.includes(id));
}

export function surveyRoleChips(field) {
  return fieldRoles(field).map(roleChip).join("");
}

export function surveySelection(d, goal, hasBot = false) {
  const fields = surveyFields(d),
    selected = new Set(d.surveyWorkspace.draftFields);
  const renderRow = (f) => {
    const roles = fieldRoles(f);
    const roleState = roles.map(([id]) => id).join(" ") || "unassigned";
    const id = esc(f.id);
    return `<div class="survey-question-row" data-survey-row data-roles="${roleState}">
      <div class="survey-question-main"><label class="survey-question-choice"><input type="checkbox" data-survey-field="${id}" ${selected.has(f.id) ? "checked" : ""}><span class="survey-question-text">${esc(f.label)}</span></label>
        <button type="button" class="survey-question-info" data-question-details="${id}" aria-label="Question details for ${esc(f.label)}" aria-controls="survey-question-preview" aria-expanded="false"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="10" cy="10" r="7.5"/><path d="M10 9v5"/><circle cx="10" cy="6.5" r=".7" fill="currentColor"/></svg></button></div>
      <button type="button" class="survey-role-button" data-act="set-survey-role" data-id="${id}" aria-label="Set role for ${esc(f.label)}" aria-haspopup="dialog" ${roles.length ? `aria-describedby="role-state-${id}"` : ""}>
        <span class="survey-role-chips" id="role-state-${id}">${roles.length ? roles.map(roleChip).join("") : "Choose role"}</span><span class="role-chevron" aria-hidden="true"></span>
      </button></div>`;
  };
  const answered = [];
  const empty = [];
  for (const field of fields) {
    const recorded =
      field.levels.length &&
      (!field.answerLabels?.length ||
        d.rows.some((row) => hasAnswer(row, field)));
    (recorded ? answered : empty).push(field);
  }
  const editGoal = b(
    "edit-survey-goal",
    goal ? "Edit goal" : "Add a goal",
    "plain",
  );
  const hasRoles = fields.some((field) => field.roles?.length);
  const roleFilter = hasRoles
    ? `<label>Filter by role<select id="survey-role-filter">${opts([["", "All roles"], ...surveyRoles, ["unassigned", "Without a role"]], "")}</select></label>`
    : "";
  return `<section class="card survey-question-selection"><h2>Choose your survey questions</h2>
    <p>Tick the questions you want to explore. Use <strong>Choose role</strong> to say how a question fits your project. Your chart previews and bot suggestions will use the questions you tick.</p>
    ${goal ? `<p class="survey-goal-summary"><strong>Your goal</strong> · ${esc(goal)} ${editGoal}</p>` : ""}
    <div class="action-row survey-setup-actions">${goal ? "" : editGoal}${hasBot && goal ? b("suggest-survey-fields", "Suggest questions for my goal") : ""}${b("variables", "Set question roles", "plain")}</div>
    ${hasBot && goal ? '<div id="bot-task-status" role="status"></div>' : ""}
    <details class="survey-role-guide"><summary>What do the question roles mean?</summary><dl>${surveyRoles.map((role) => `<dt>${roleChip(role)}</dt><dd>${role[2]}</dd>`).join("")}</dl><p>You can give a question more than one role or leave it unassigned.</p></details>
    <div class="survey-question-tools">${fields.length > 8 ? '<label>Find a question<input type="search" id="survey-question-search" placeholder="Type part of a question"></label>' : ""}${roleFilter}</div>
    <div class="survey-question-list" role="group" aria-label="Questions available to visualise">${fields.length ? '<div class="survey-list-head" aria-hidden="true"><span>Question</span><span>Question role <small>(optional)</small></span></div>' : ""}${answered.map(renderRow).join("")}${empty.length ? `<details class="survey-empty-fields"><summary>Fields without recorded answers (${empty.length})</summary>${empty.map(renderRow).join("")}</details>` : ""}${fields.length ? "" : "<p>No survey questions are available. Open Import settings below to review the column types.</p>"}</div>
    <section id="survey-question-preview" class="survey-question-preview" tabindex="-1" aria-labelledby="question-preview-title" hidden></section>
    <p id="survey-no-matches" hidden>No questions match. Try another search or role.</p>
    <div class="action-row step-actions">${b("start-survey-visuals", "Preview charts", "primary", selected.size ? "" : "disabled")}<span id="survey-selection-count" role="status">${selected.size} selected</span>${d.surveyWorkspace.fields.length ? b("cancel-survey-fields", "Keep previous selection", "plain") : ""}</div>
  </section>`;
}
export function filterSurveyQuestions() {
  const role = document.getElementById("survey-role-filter")?.value;
  const search =
    document
      .getElementById("survey-question-search")
      ?.value.trim()
      .toLocaleLowerCase() || "";
  let count = 0;
  for (const row of document.querySelectorAll("[data-survey-row]")) {
    const matches =
      (!role || row.dataset.roles.split(" ").includes(role)) &&
      row
        .querySelector(".survey-question-text")
        .textContent.toLocaleLowerCase()
        .includes(search);
    row.hidden = !matches;
    if (matches) count++;
  }
  const empty = document.getElementById("survey-no-matches");
  if (empty) empty.hidden = count > 0;
}

// Editing a role can rebuild the list (and add its first role filter).
// Keep the student on the question they were editing in a long survey.
export function refreshSurveySelection(render, fieldId) {
  const list = document.querySelector(
    ".survey-question-selection .survey-question-list",
  );
  if (!list) return render();
  const search = document.getElementById("survey-question-search")?.value || "";
  const role = document.getElementById("survey-role-filter")?.value || "";
  const expanded = list.querySelector(".survey-empty-fields")?.open;
  const scroll = list.scrollTop;
  render();
  const next = document.querySelector(
    ".survey-question-selection .survey-question-list",
  );
  if (!next) return;
  const searchInput = document.getElementById("survey-question-search");
  const filter = document.getElementById("survey-role-filter");
  if (searchInput) searchInput.value = search;
  if (filter) filter.value = role;
  const emptyFields = next.querySelector(".survey-empty-fields");
  if (emptyFields) emptyFields.open = expanded;
  filterSurveyQuestions();
  next.scrollTop = scroll;
  requestAnimationFrame(() => {
    if (!next.isConnected || document.getElementById("dialog")?.open) return;
    const rowButton = next.querySelector(
      `[data-act="set-survey-role"][data-id="${CSS.escape(fieldId)}"]`,
    );
    const target = rowButton?.closest("[data-survey-row]")?.hidden
      ? filter || searchInput
      : rowButton;
    target?.focus({ preventScroll: true });
  });
}

export function reviewSurveySuggestions(d, suggestions) {
  const valid = new Map(surveyFields(d).map((f) => [f.id, f]));
  const accepted = new Set();
  return (Array.isArray(suggestions) ? suggestions : [])
    .flatMap((item) => {
      if (!item || !valid.has(item.id) || accepted.has(item.id)) return [];
      const roles = suggestedSurveyRoles(valid.get(item.id), item.roles);
      if (!roles.length) return [];
      accepted.add(item.id);
      return [
        {
          field: valid.get(item.id),
          roles,
          reason:
            typeof item.reason === "string" ? item.reason.slice(0, 400) : "",
        },
      ];
    })
    .slice(0, 12);
}
export function suggestedQuestionRows(suggestions) {
  return suggestions
    .map(
      ({ field, roles, reason }) =>
        `<label class="survey-question-row"><input type="checkbox" data-suggested-field="${esc(field.id)}" checked><span>${esc(field.label)}<small>${esc(reason)}</small></span><span class="survey-role-chips">${surveyRoleChips({ roles })}</span></label>`,
    )
    .join("");
}

export function questionRoleEditor(field) {
  return (
    "<p>" +
    esc(field.label) +
    "</p><fieldset><legend>Which roles does this question play?</legend>" +
    surveyRoles
      .map(
        (role) =>
          `<label class="tick"><input type="checkbox" name="survey-role" value="${role[0]}" ${field.roles?.includes(role[0]) ? "checked" : ""}><span>${roleChip(role)} ${role[2]}</span></label>`,
      )
      .join("") +
    "</fieldset>"
  );
}
