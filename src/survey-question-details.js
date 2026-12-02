import { esc } from "./chart.js";
import { optionLevels } from "./survey-answers.js";

// A questionnaire may declare options nobody chose. A response-only CSV can
// only tell us what was recorded. Written answers never serve as option labels.
export function questionAnswerDetails(field) {
  if (
    field.type === "text" ||
    field.roles?.includes("open") ||
    /_TEXT$/i.test(field.raw || "")
  )
    return { note: "Respondents write their own answer." };

  const declared =
    field.answerLabels?.map(([, label]) => label) ||
    field.checkboxIndicators?.map((option) => option.label);
  if (
    declared?.length ||
    field.type === "ordered" ||
    field.optionOrderConfirmed
  )
    return {
      heading: "Answer options",
      options: optionLevels(field, declared || []),
    };

  if (field.type === "number") {
    const values = field.levels || [];
    if (
      values.length &&
      values.length <= 11 &&
      values.every(
        (v) => Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 10,
      )
    )
      return {
        heading: "Numbers recorded in this file",
        options: [...values].sort((a, b) => Number(a) - Number(b)),
      };
    return { note: "Respondents enter a number." };
  }
  if (field.type === "date") return { note: "Respondents enter a date." };
  if (!["category", "ordered", "multiple"].includes(field.type))
    return { note: "This field has no fixed answer options." };
  const options = optionLevels(field);
  return options.length
    ? { heading: "Answer options found in this file", options }
    : { note: "This file contains no recorded answer options." };
}

function questionCard(field) {
  const { heading, options, note } = questionAnswerDetails(field);
  return `<button type="button" class="question-preview-close" aria-label="Close question details">×</button>
    <strong id="question-preview-title">${esc(field.label)}</strong>
    ${options ? `<p class="question-options-heading">${heading}</p><ul class="question-options">${options.map((option) => `<li>${esc(option)}</li>`).join("")}</ul>` : `<p>${note}</p>`}
    ${["category", "ordered", "number"].includes(field.type) && !field.roles?.includes("open") && !/_TEXT$/i.test(field.raw || "") ? `<button type="button" class="plain" data-act="field" data-field="${esc(field.id)}">Edit answer options</button>` : ""}`;
}

let unbind;
// The picker is re-rendered after role edits and project changes. Keep one
// preview for the active picker and build the option list only when requested.
export function bindSurveyQuestionDetails(root, dataset) {
  unbind?.();
  unbind = null;
  const panel = root.querySelector("#survey-question-preview");
  if (!panel) return;
  const list = root.querySelector(
    ".survey-question-selection .survey-question-list",
  );
  const fields = new Map(dataset.fields.map((field) => [field.id, field]));
  let trigger,
    pinned,
    timer,
    returningFocus = false;
  const listeners = new AbortController();
  const { signal } = listeners;
  unbind = () => {
    clearTimeout(timer);
    listeners.abort();
  };

  function close(restoreFocus = false) {
    clearTimeout(timer);
    const previous = trigger;
    if (previous) {
      previous.setAttribute("aria-expanded", "false");
      previous.removeAttribute("aria-describedby");
    }
    trigger = null;
    pinned = false;
    panel.hidden = true;
    if (restoreFocus && previous?.isConnected) {
      returningFocus = true;
      previous.focus({ preventScroll: true });
      returningFocus = false;
    }
  }
  function position() {
    if (!trigger) return;
    const rect = trigger
      .closest(".survey-question-main")
      .getBoundingClientRect();
    const bounds = list.getBoundingClientRect();
    if (
      rect.bottom <= Math.max(0, bounds.top) ||
      rect.top >= Math.min(innerHeight, bounds.bottom)
    )
      return close();
    const gap = 6,
      edge = 12;
    // Keep the actions beneath the question list reachable while reading a card.
    const below =
      Math.min(innerHeight - edge, bounds.bottom) - rect.bottom - gap;
    const above = rect.top - edge - gap;
    const down =
      below >= Math.min(290, panel.scrollHeight + 2) || below >= above;
    panel.style.maxHeight =
      Math.min(340, Math.max(80, down ? below : above)) + "px";
    panel.style.left =
      Math.max(
        edge,
        Math.min(rect.left, innerWidth - panel.offsetWidth - edge),
      ) + "px";
    panel.style.top =
      Math.max(
        edge,
        down ? rect.bottom + gap : rect.top - gap - panel.offsetHeight,
      ) + "px";
  }
  function show(button, pin = false) {
    clearTimeout(timer);
    if (!button?.isConnected) return;
    if (trigger !== button) {
      close();
      const field = fields.get(button.dataset.questionDetails);
      if (!field) return;
      panel.innerHTML = questionCard(field);
      panel.scrollTop = 0;
      trigger = button;
    }
    pinned ||= pin;
    trigger.setAttribute("aria-expanded", "true");
    trigger.setAttribute("aria-describedby", panel.id);
    panel.hidden = false;
    position();
    if (pin && trigger) panel.focus({ preventScroll: true });
  }
  function delayedClose() {
    clearTimeout(timer);
    if (!pinned) timer = setTimeout(close, 180);
  }

  for (const button of list.querySelectorAll("[data-question-details]")) {
    const source = button.closest(".survey-question-main");
    source.onpointerenter = (event) => {
      if (event.pointerType !== "mouse" || pinned) return;
      clearTimeout(timer);
      timer = setTimeout(() => show(button), 320);
    };
    source.onpointerleave = delayedClose;
    button.onfocus = () => {
      if (!returningFocus && !pinned) show(button);
    };
    button.onblur = delayedClose;
    button.onclick = () => {
      if (trigger === button && pinned) close(true);
      else show(button, true);
    };
  }
  panel.onpointerenter = () => clearTimeout(timer);
  panel.onpointerleave = delayedClose;
  panel.onclick = (event) => {
    if (event.target.closest(".question-preview-close")) close(true);
  };
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (
        trigger &&
        !panel.contains(event.target) &&
        !event.target.closest("[data-question-details]")
      )
        close();
    },
    { signal },
  );
  document.addEventListener(
    "focusin",
    (event) => {
      if (trigger && !panel.contains(event.target) && event.target !== trigger)
        close();
    },
    { signal },
  );
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape" && trigger) {
        event.preventDefault();
        close(panel.contains(document.activeElement));
      }
    },
    { signal },
  );
  document.addEventListener(
    "scroll",
    (event) => {
      if (trigger && !panel.contains(event.target)) position();
    },
    { capture: true, passive: true, signal },
  );
  window.addEventListener("resize", position, { signal });
}
