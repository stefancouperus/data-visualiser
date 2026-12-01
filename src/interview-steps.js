import { button } from "./ui.js";
import { esc } from "./chart.js";

const sectionIds = ["iv-step-upload", "iv-step-codebook", "iv-step-apply"];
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
  if (!sectionIds.includes(id)) return false;
  const section = document.getElementById(id);
  const heading = section?.querySelector("h2");
  if (!heading) return false;
  document.querySelectorAll(".iv-step-link").forEach((link) => {
    if (link.dataset.target === id)
      link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  });
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  section.scrollIntoView({ block: "start" });
  if (id === "iv-step-apply") revealInterviewBookmark();
  return true;
}

export function interviewSteps(dataset, state, approved, awaitingGoal = false) {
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
  const steps = [
    ["upload", "Upload transcripts", count + " uploaded"],
    [
      "codebook",
      "Set up your codebook",
      needsBookReview
        ? "Manual review required"
        : fileDraft
          ? "Draft codebook"
          : approved
            ? "Codebook ready"
            : "Choose a method",
      needsBookReview,
    ],
    [
      "apply",
      "Apply your labels",
      needsCodingReview
        ? "Manual review required"
        : state.done.length + " of " + count + " checked",
      needsCodingReview,
    ],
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
          `data-target="${target}" aria-label="Step ${i + 1}. ${title}" aria-description="${status}" ${state.section === target ? 'aria-current="location"' : ""} ${awaitingGoal && i > 0 ? "disabled" : 'aria-controls="' + target + '"'}`,
        ) +
        "</li>"
      );
    })
    .join("")}</ol></nav>`;
}

export function transcriptUploadStep(dataset, state) {
  const n = dataset.sources.length;
  return `<section class="iv-stage iv-upload-stage" id="iv-step-upload" aria-labelledby="iv-upload-heading">
    <div><h2 id="iv-upload-heading" tabindex="-1">1. Upload interview transcripts</h2>
    <details data-chart-options="iv-uploaded-transcripts"><summary>${n} ${n === 1 ? "transcript" : "transcripts"} in this project</summary><ul>${dataset.sources.map((name) => "<li>" + esc(name) + "</li>").join("")}</ul></details></div>
    ${button("iv-add", "Add transcripts", "", state.draft ? 'disabled title="Finish or discard the current bot draft to add transcripts."' : 'title="Add one or more files, or a transcript folder"')}
    </section>`;
}
