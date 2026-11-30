import { esc } from "./chart.js";
import { button as b, opts } from "./ui.js";
import { surveyFields } from "./survey-workspace.js";

import { suggestedSurveyRoles, surveyRoles } from "./variable-roles.js";

const roleNames = Object.fromEntries(
  surveyRoles.map(([id, name]) => [id, name]),
);
const roleHelp = Object.fromEntries(
  surveyRoles.map(([id, , help]) => [id, help]),
);

export function surveySelection(d, goal, hasBot = false) {
  const fields = surveyFields(d),
    selected = new Set(d.surveyWorkspace.draftFields);
  const renderRow = (f) => {
    const roles = Object.keys(roleNames).filter((role) =>
      f.roles?.includes(role),
    );
    const chips = roles
      .map(
        (r) =>
          `<span class="role-chip" data-role="${r}" title="${esc(roleHelp[r])}">${roleNames[r]}</span>`,
      )
      .join("");
    return `<div class="survey-question-row" data-survey-row data-roles="${roles.join(" ") || "unassigned"}"><label class="survey-question-choice"><input type="checkbox" data-survey-field="${esc(f.id)}" ${selected.has(f.id) ? "checked" : ""}><span class="survey-question-text">${esc(f.label)}</span></label><div class="survey-question-role">${chips}<button type="button" class="plain survey-role-button" data-act="set-survey-role" data-id="${esc(f.id)}" aria-label="Set role for ${esc(f.label)}" ${selected.has(f.id) ? "" : "hidden"}>${roles.length ? "Edit role" : "Set role"}</button></div></div>`;
  };
  const answered = fields.filter((f) => f.levels.length);
  const empty = fields.filter((f) => !f.levels.length);
  const editGoal = b(
    "edit-survey-goal",
    goal ? "Edit goal" : "Add a goal",
    "plain",
  );
  const hasRoles = fields.some((field) => field.roles?.length);
  const roleFilter = hasRoles
    ? `<label>Show questions<select id="survey-role-filter">${opts([["", "All roles"], ...Object.entries(roleNames), ["unassigned", "Without a role"]], "")}</select></label>`
    : "";
  return `<section class="card survey-question-selection"><h2>Choose your survey questions</h2>
    <p class="survey-goal-summary">${goal ? `<strong>Your goal</strong> · ${esc(goal)} ` : ""}${editGoal}</p>
    <p>Only the questions you tick will appear in your charts, comparisons and bot suggestions. You can change them later.</p>
    ${hasBot && goal ? b("suggest-survey-fields", "Suggest questions for my goal") + '<div id="bot-task-status" role="status"></div>' : ""}
    <div class="survey-question-tools">${fields.length > 8 ? '<label>Find a question<input type="search" id="survey-question-search" placeholder="Type part of a question"></label>' : ""}${roleFilter}</div>
    <div class="survey-question-list" role="group" aria-label="Questions available to visualise">${answered.map(renderRow).join("")}${empty.length ? `<details class="survey-empty-fields"><summary>Fields without recorded answers (${empty.length})</summary>${empty.map(renderRow).join("")}</details>` : ""}${fields.length ? "" : "<p>No survey questions are available. Return to Check to review the column types.</p>"}</div><p id="survey-no-matches" hidden>No questions match. Try another search or role.</p><div class="action-row step-actions">${b("start-survey-visuals", "Visualise selected questions", "primary", selected.size ? "" : "disabled")}<span id="survey-selection-count" role="status">${selected.size} selected</span>${d.surveyWorkspace.fields.length ? b("cancel-survey-fields", "Keep previous selection", "plain") : ""}</div>
    <div class="survey-role-footer">${b("variables", "Set question roles", "plain")}<details><summary>What do the question roles mean?</summary><dl>${Object.keys(
      roleNames,
    )
      .map(
        (r) =>
          `<dt><span class="role-chip" data-role="${r}">${roleNames[r]}</span></dt><dd>${roleHelp[r]}</dd>`,
      )
      .join(
        "",
      )}</dl><small>A question can have several roles, or you can leave its role open.</small></details></div></section>`;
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
        `<label class="survey-question-row"><input type="checkbox" data-suggested-field="${esc(field.id)}" checked><span>${esc(field.label)}<small>${esc(reason)}</small></span><span class="survey-role-chips">${roles.map((r) => `<span class="role-chip" data-role="${r}">${roleNames[r]}</span>`).join("")}</span></label>`,
    )
    .join("");
}

export function questionRoleEditor(field) {
  return (
    "<p>" +
    esc(field.label) +
    "</p><fieldset><legend>Which roles does this question play?</legend>" +
    Object.keys(roleNames)
      .map(
        (r) =>
          `<label class="tick"><input type="checkbox" name="survey-role" value="${r}" ${field.roles?.includes(r) ? "checked" : ""}><span><strong>${roleNames[r]}</strong> · ${roleHelp[r]}</span></label>`,
      )
      .join("") +
    "</fieldset>"
  );
}
