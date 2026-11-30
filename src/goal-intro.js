import { esc } from "./chart.js";
import { focusLimit } from "./research-focus.js";
import { button as b, icon } from "./ui.js";

export function courseAccessControls(unlocking, allowManual = false) {
  return `<div class="bot-access${allowManual ? " goal-access" : ""}"><label for="course">Workshop course code</label>
    <input id="course" type="password" autocomplete="off" aria-describedby="course-error"><div id="course-error" role="alert"></div>
    <div class="action-row">${b("unlock", unlocking ? "Unlocking…" : "Unlock the bot", "primary", unlocking ? "disabled" : "")}${allowManual ? b("goal-manual", "Continue without the bot", "plain") : ""}</div>
    <div id="bot-task-status" role="status"></div></div>`;
}

export function goalIntro(method, project, { hasBot, unlocked, unlocking }) {
  const interview = method === "interview";
  if (hasBot && !unlocked && !project.manualGoalEntry)
    return `<section class="card goal-intro" aria-labelledby="goal-heading">
      <div class="goal-heading">${icon("bot")}<h2 id="goal-heading">Start with the Data bot</h2></div>
      <p>Unlock the bot to share what you want to find out.</p>${courseAccessControls(unlocking, true)}</section>`;
  const guidance = interview
    ? "Which experiences, views or differences are you looking for in the interviews?"
    : "Which answers do you want to understand or compare?";
  const help = unlocked
    ? interview
      ? "The bot will use your goal when suggesting labels."
      : "The bot will use your goal to suggest survey questions to explore."
    : "You can add a goal now and enable the bot later.";
  return `<section class="card goal-intro" aria-labelledby="goal-heading">
    <div class="goal-heading">${icon(unlocked ? "bot" : "explore")}<h2 id="goal-heading"><label for="workflow-goal">What do you want to find out?</label></h2></div>
    <p id="goal-guidance">${guidance}</p>
    <textarea id="workflow-goal" rows="3" maxlength="${focusLimit}" aria-describedby="goal-guidance goal-help" placeholder="Describe your research question in a sentence or two.">${esc(project.goalDraft ?? project.researchFocus)}</textarea>
    <small id="goal-help">Optional. ${help}</small>
    <div class="action-row">${b("continue-goal", interview ? "Continue to coding" : "Next: choose questions", "primary")}</div></section>`;
}

export function goalSummary(project) {
  const goal = project.researchFocus;
  return `<div class="workspace-goal">${goal ? `<strong>Research goal</strong> <span>${esc(goal)}</span>` : ""}${b("editfocus", goal ? "Edit goal" : "Add research goal", "plain")}</div>`;
}
