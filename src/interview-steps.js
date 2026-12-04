import { button } from "./ui.js";
import { esc } from "./chart.js";

const sectionIds = ["iv-step-upload", "iv-step-codebook", "iv-step-apply"];
export const isInterviewSection = (id) => sectionIds.includes(id);
export function interviewSetupPath(state) {
  if (["inductive", "deductive"].includes(state.setupPath)) return state.setupPath;
  if (state.method === "book") return "deductive";
  return state.method === "inductive" ? "inductive" : "";
}
export function codebookDraftStrategy(dataset, state) {
  if (state.draft?.sample) return "inductive";
  const draft = dataset.coding?.bookDraft;
  if (!draft) return "";
  if (draft.method === "upload") return "deductive";
  if (["inductive", "deductive"].includes(draft.strategy)) return draft.strategy;
  return interviewSetupPath(state) || "deductive";
}
export function activeInterviewSection(dataset, state, awaitingGoal = false) {
  if (isInterviewSection(state.section)) return state.section;
  if (awaitingGoal) return "iv-step-upload";
  if (state.draft)
    return state.draft.sample ? "iv-step-codebook" : "iv-step-apply";
  if (dataset.coding?.bookDraft) return "iv-step-codebook";
  return state.established ? "iv-step-apply" : "iv-step-codebook";
}
export function revealInterviewBookmark() {
  const reader = document.querySelector("#iv-active-transcript .iv-text");
  const selected = reader?.querySelector(".iv-selected");
  if (!selected) return;
  const offset =
    selected.getBoundingClientRect().top - reader.getBoundingClientRect().top;
  if (offset < 0 || offset + selected.offsetHeight > reader.clientHeight)
    reader.scrollTop += offset;
}
export function focusInterviewSection(id) {
  if (!isInterviewSection(id)) return false;
  const section = document.getElementById(id);
  const heading = section?.querySelector("h2");
  if (!heading) return false;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  const nav = document.querySelector(".iv-step-nav");
  if (
    nav &&
    (nav.getBoundingClientRect().top < 0 ||
      nav.getBoundingClientRect().bottom > window.innerHeight)
  ) {
    nav.scrollIntoView({ block: "start" });
  }
  if (id === "iv-step-apply") revealInterviewBookmark();
  return true;
}

function interviewSteps(dataset, state, approved, active) {
  const count = dataset.sources.length;
  const readyDraft = state.draft && state.draft.next === state.draft.total;
  const fileDraft = dataset.coding?.bookDraft;
  const needsBookReview =
    (fileDraft?.method === "upload" &&
      fileDraft.entries.some((e) => e.label.trim())) ||
    (readyDraft && state.draft.sample && state.draft.matches.length > 0);
  const needsCodingReview =
    readyDraft &&
    !state.draft.sample &&
    (state.draft.matches.length > 0 || state.draft.unresolved?.length > 0);
  const method = interviewSetupPath(state);
  let bookStatus;
  if (needsBookReview) bookStatus = "Manual review required";
  else if (fileDraft || state.draft?.sample) bookStatus = "Draft codebook";
  else if (approved) bookStatus = "Codebook ready";
  else if (method)
    bookStatus = method === "deductive" ? "Deductive" : "Inductive";
  else
    bookStatus =
      state.method === "imported"
        ? "Confirm imported labels"
        : "Choose a method";
  let codingStatus = approved
    ? state.done.length + " of " + count + " checked"
    : "Codebook needed";
  if (state.draft && !state.draft.sample) codingStatus = "Coding draft";
  if (needsCodingReview) codingStatus = "Manual review required";
  const steps = [
    ["upload", "Upload transcripts", count + " uploaded"],
    ["codebook", "Set up your codebook", bookStatus, needsBookReview],
    ["apply", "Apply your labels", codingStatus, needsCodingReview],
  ];
  return `<nav class="iv-step-nav" aria-label="Interview coding steps"><ol>${steps
    .map(([key, title, status, review], i) => {
      const target = "iv-step-" + key;
      return (
        "<li>" +
        button(
          "iv-jump",
          `<span class="iv-step-number" aria-hidden="true">${i + 1}</span><span><strong>${title}</strong><small${review ? ' class="iv-review-label"' : ""}>${status}</small></span>`,
          "iv-step-link",
          `data-target="${target}" aria-label="Step ${i + 1}. ${title}" aria-description="${status}" aria-controls="iv-active-step" ${active === target ? 'aria-current="location"' : ""}`,
        ) +
        "</li>"
      );
    })
    .join("")}</ol></nav>`;
}

export function interviewWorkspaceFrame(
  dataset,
  state,
  approved,
  active,
  panel,
  storageStatus,
) {
  return (
    interviewSteps(dataset, state, approved, active) +
    '<div id="iv-active-step">' +
    panel +
    "</div>" +
    '<footer class="iv-project-footer"><small data-iv-storage role="status">' +
    esc(storageStatus || "Your coding is saved in this browser.") +
    "</small>" +
    button("download", "Save coding project", "plain") +
    "</footer>"
  );
}

export function transcriptUploadStep(dataset, state, content) {
  const n = dataset.sources.length;
  const draftStep = state.draft?.sample ? "iv-step-codebook" : "iv-step-apply";
  const disabled = state.draft ? 'disabled title="Finish or discard the current bot draft to add transcripts."' : "";
  return `<section class="iv-stage iv-upload-stage" id="iv-step-upload" aria-labelledby="iv-upload-heading">
    <div class="iv-upload-controls"><div><h2 id="iv-upload-heading" tabindex="-1">1. Upload interview transcripts</h2>
    <details data-chart-options="iv-uploaded-transcripts"><summary>${n} ${n === 1 ? "transcript" : "transcripts"} in this project</summary><ul>${dataset.sources.map((name) => "<li>" + esc(name) + "</li>").join("")}</ul></details></div>
    <div class="action-row">
      ${button("iv-add", "Add transcripts", "", disabled || 'title="Add one or more files, or a transcript folder"')}
      ${button("paste-transcript", "Paste a transcript", "", disabled)}
    </div>
    </div>
    ${state.draft ? "<p>Finish the current bot draft before adding transcripts. " + button("iv-jump", "Go to the draft", "plain", 'data-target="' + draftStep + '"') + "</p>" : ""}
    ${content || ""}
    </section>`;
}
