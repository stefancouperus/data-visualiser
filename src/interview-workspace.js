import { interviewApplication } from "./interview-application.js";
import { questionLink, questionsForLinks } from "./interview-question-links.js";
import {
  activeInterviewSection,
  codebookDraftStrategy,
  interviewSetupPath,
  interviewWorkspaceFrame,
  revealInterviewBookmark,
  transcriptUploadStep,
} from "./interview-steps.js";
import {
  guideForQuestionCategory,
  prepareCategoryReview,
  splitCategorySuggestions,
  fullCodePath,
  reviewCategoryKey,
} from "./interview-category-review.js";
import { codingSelection } from "./coding-passages.js";
import {
  chooseCodingPassages,
  showQuestionPreview,
} from "./interview-passage-selection.js";
import { transcriptIndex } from "./transcript-index.js";
import {
  labelAppearance,
  groupCodebookEntries,
  rememberLabelAppearance,
} from "./label-appearance.js";
import { esc } from "./chart.js";
import { botSession } from "./bot-access.js";
import { focusLimit } from "./research-focus.js";
import {
  bindSampleLabelEditor,
  reviewVocabulary,
  sampleLabelEditor,
  sampleLabels,
} from "./inductive-review.js";
import {
  applyCodingBatch,
  approvedBook,
  secondLookPassages,
  rememberDeclinedLabels,
  labelKey,
  checkedCollectedSuggestions,
  codingLimits,
  discoveryLimit,
} from "./coding.js";
import { manageQuestionLinks } from "./interview-question-links-ui.js";
import {
  codingControls,
  bindCodingControls,
  pendingCodebookExtraction,
} from "./codebook-ui.js";
import {
  chip,
  transcriptOrdinals,
  manageLabels,
  manageCategories,
  editPassageLabels,
} from "./interview-manual.js";
import {
  askForm,
  busyIndicator,
  interviewReviewNotice,
  button as b,
  formselect,
  get,
  modal,
  notice,
  val,
} from "./ui.js";
import {
  interviews,
  selectInterviewSource,
  sharedBook,
  pruneEmptyQuotations,
  establish,
  finishInterview,
  balancedSample,
  interviewBatches,
  reviewedMatches,
  coveredByQuotation,
  draftGuide,
} from "./interviews.js";

const jobs = new WeakMap();
const choosingStrategy = new WeakSet();
export function interviewActivity(d) {
  const job = jobs.get(d);
  if (!job || job.draft !== d.interviews?.draft) return "";
  const { draft } = job;
  if (draft.next >= draft.total) return "Saving your coding draft…";
  if (job.stop) return "Finishing this batch before pausing…";
  const action = draft.verifying
    ? "Checking the evidence"
    : draft.sample
      ? "Suggesting labels"
      : draft.reviewPass === "missed"
        ? "Checking for missed labels"
        : "Applying your labels";
  return action + " · batch " + (draft.next + 1) + " of " + draft.total;
}

function labelList(d, entries, className = "iv-legend") {
  const styles = labelAppearance(d, entries);
  const groups = groupCodebookEntries(
    entries,
    (entry) => entry.category || styles.get(labelKey(entry.label))?.category,
  );
  const renderEntries = (members) =>
    members
      .map(
        (entry) =>
          "<div>" +
          chip(entry.label, styles) +
          (entry.definition
            ? "<small>" + esc(entry.definition) + "</small>"
            : "") +
          "</div>",
      )
      .join("");
  const content = groups.some(([name]) => name)
    ? groups
        .map(
          ([name, members], i) =>
            '<details class="iv-label-category" data-chart-options="label-category-' +
            className.replace(/ /g, "-") +
            "-" +
            i +
            '"><summary>' +
            esc(name || "Labels without a category") +
            " · " +
            members.length +
            (members.length === 1 ? " label" : " labels") +
            "</summary>" +
            renderEntries(members) +
            "</details>",
        )
        .join("")
    : renderEntries(entries);
  return '<div class="' + className + '">' + content + "</div>";
}

const strategyNames = {
  inductive: "Develop labels from passages (inductive)",
  deductive: "Extract labels from a codebook (deductive)",
};

function strategyPicker(d, selected) {
  if (!selected || choosingStrategy.has(d)) {
    const buttons = Object.entries(strategyNames).map(([key, title]) =>
      b(
        "iv-method",
        title,
        "",
        `data-method="${key}" aria-pressed="${key === selected}"`,
      ),
    );
    return (
      '<div class="iv-stage-actions" role="group" aria-label="Choose your codebook strategy">' +
      buttons.join("") +
      "</div>"
    );
  }
  return (
    '<div class="iv-strategy-summary"><strong>' +
    strategyNames[selected] +
    "</strong>" +
    b("iv-change-strategy", "Change strategy") +
    "</div>"
  );
}

function codebookSetup(d, state, labels, sampleReview) {
  const draft = d.coding?.bookDraft;
  const approved = state.established ? approvedBook(d) : [];
  const disabled = state.draft ? "disabled" : "";
  const extracting = pendingCodebookExtraction(d);
  const origin =
    codebookDraftStrategy(d, state) || (extracting ? "deductive" : "");
  const path = interviewSetupPath(state) || origin;
  const otherDraft = origin && path !== origin;
  const picking = !path || choosingStrategy.has(d);
  let setup = strategyPicker(d, path);
  if (!picking && otherDraft) {
    setup +=
      '<div class="iv-other-strategy"><small>' +
      (extracting || interviewActivity(d)
        ? "The bot is working on your "
        : "You have an unfinished ") +
      origin +
      " draft.</small> " +
      b(
        "iv-method",
        "Return to " + origin + " draft",
        "plain",
        'data-method="' + origin + '"',
      ) +
      "</div>";
  }
  if (!picking && !otherDraft && sampleReview) setup += sampleReview;
  else if (!picking && !otherDraft && draft) {
    const named = draft.entries.filter((entry) => entry.label.trim());
    setup +=
      '<section class="iv-book-draft"><h3>Draft labels to review</h3>' +
      (draft.name ? "<small>" + esc(draft.name) + "</small>" : "") +
      (named.length
        ? labelList(d, named, "iv-legend iv-draft-legend")
        : "<p>Add a label or check the source in the editor.</p>") +
      (draft.method === "upload"
        ? interviewReviewNotice(
            "Check the extracted labels before adding them to your codebook.",
          )
        : "") +
      b(
        "iv-reviewbook",
        "Review draft labels",
        draft.method === "upload" ? "primary iv-review-action" : "primary",
        disabled,
      ) +
      "</section>";
  } else if (!picking) {
    const inductive = path === "inductive";
    const codingDraft = state.draft && !state.draft.sample;
    const busy =
      codingDraft || interviewActivity(d) || (otherDraft && extracting);
    setup +=
      '<div class="iv-method-options" role="group" aria-label="' +
      (inductive
        ? "Develop labels from passages"
        : "Enter or upload your codebook") +
      '">' +
      b(
        "iv-enterbook",
        inductive ? "Enter labels manually" : "Enter codebook manually",
        "",
        'data-method="' + path + '" ' + (busy || extracting ? "disabled" : ""),
      ) +
      '<div class="iv-method-bot">' +
      b(
        inductive ? "iv-sample" : "iv-book",
        inductive
          ? "Data bot suggests labels"
          : "Data bot extracts labels from an uploaded codebook",
        "",
        'aria-describedby="iv-bot-method-review" ' + (busy ? "disabled" : ""),
      ) +
      '<small id="iv-bot-method-review"><strong class="iv-review-label">Manual review required.</strong> ' +
      (inductive
        ? "Choose which interviews and passages the bot reads. Check its suggested labels."
        : "Check the labels and categories extracted from your file.") +
      "</small></div></div>";
    if (codingDraft)
      setup +=
        "<p>" +
        b(
          "iv-jump",
          "Review coding in Step 3",
          "plain",
          'data-target="iv-step-apply"',
        ) +
        " before starting another codebook draft.</p>";
  }
  let list = "";
  if (labels.length) {
    const keys = new Set(approved.map((entry) => labelKey(entry.label)));
    const earlier = approved.length
      ? labels.filter((entry) => !keys.has(labelKey(entry.label)))
      : [];
    list =
      '<div class="iv-project-vocabulary"><h3 id="iv-project-labels" tabindex="-1">' +
      (approved.length
        ? "Approved project labels"
        : "Project labels to confirm") +
      "</h3>" +
      labelList(d, approved.length ? approved : labels) +
      (earlier.length
        ? "<details><summary>Other labels already in this project</summary>" +
          labelList(d, earlier) +
          "</details>"
        : "") +
      (approved.length ? "" : b("iv-editbook", "Manage labels", "plain")) +
      "</div>";
  }
  const confirmation =
    !approved.length && labels.length && !draft && !sampleReview
      ? b(
          "iv-establish",
          "Use these labels for all interviews",
          "primary",
          disabled,
        )
      : "";
  return (
    '<section class="iv-stage iv-tools" id="iv-step-codebook" aria-labelledby="iv-codebook-heading"><h2 id="iv-codebook-heading" tabindex="-1">2. Set up your codebook</h2>' +
    setup +
    list +
    (approved.length
      ? '<div class="iv-stage-actions">' +
        b("iv-editbook", "Manage labels", "plain") +
        b("iv-categories", "Manage categories", "plain") +
        "</div>"
      : "") +
    confirmation +
    (approved.some((entry) => entry.category) || d.coding?.questionLinks?.length
      ? b(
          "iv-question-links",
          "Link questions to categories",
          "plain",
          disabled,
        )
      : "") +
    "</section>"
  );
}

function eligibleTranscript(ps) {
  const index = transcriptIndex(ps);
  const included = codingSelection(index.originals);
  return ps.filter((p) => included.has(index.positions.get(p.id).original.id));
}

function applyCodebookTitle(d) {
  return d.sources.length === 1
    ? "Apply codebook to interview"
    : "Apply codebook to interviews";
}
export function interviewScreen(
  d,
  storageStatus = "",
  { awaitingGoal = false, uploadContent = "" } = {},
) {
  const s = interviews(d);
  const active = activeInterviewSection(d, s, awaitingGoal);
  const shared = s.established && approvedBook(d).length > 0;
  const frame = (panel) =>
    interviewWorkspaceFrame(d, s, shared, active, panel, storageStatus);
  if (active === "iv-step-upload")
    return frame(transcriptUploadStep(d, s, uploadContent));
  rememberLabelAppearance(d);
  const book = active === "iv-step-codebook" ? sharedBook(d) : [];
  const activity = interviewActivity(d),
    job = jobs.get(d),
    draft = s.draft;
  const draftSources = draft ? draft.sources || [draft.source] : [];
  let reviewPanel = "";
  if (draft && (active === "iv-step-codebook") === !!draft.sample) {
    const ready = !job && draft.next === draft.total;
    const reviewLabel = draft.sample
      ? "Review draft labels"
      : "Review suggested coding";
    const rows = draft.sample
      ? sampleLabels(
          draft.matches,
          shared ? approvedBook(d) : book,
          draft.labelEdits,
        )
      : [];
    const preview = rows.filter((row) => row.keep);
    const requiresReview =
      ready && (draft.matches.length > 0 || draft.unresolved?.length > 0);
    reviewPanel = `<section class="iv-review" aria-live="polite">
      <h3>${draft.sample ? (ready ? "Draft labels to review" : "Developing labels from passages") : draft.reviewPass === "missed" ? "Second look for missed labels" : "Bot coding draft"}</h3>
      ${activity ? busyIndicator(activity, false) : ""}
      ${requiresReview ? interviewReviewNotice(draft.sample ? "Check the suggested labels before adding them to your codebook." : "Check the suggested matches before applying labels to the transcripts.", "iv-pending-review") : ""}
      <p>${draft.next} of ${draft.total} batches processed · ${draft.sample ? rows.length + (rows.length === 1 ? " suggested label" : " suggested labels") : draft.matches.length + " suggested matches"}${draft.unresolved?.length ? " · " + draft.unresolved.length + " category decisions to review" : ""}</p>
      <small>Interviews in this draft: ${draftSources.map(esc).join(", ")}</small>
      ${preview.length ? labelList(d, preview, "iv-legend iv-draft-legend") : ""}
      ${draft.error ? "<p>" + esc(draft.error) + "</p>" : ""}
      ${job ? b("iv-stop", "Pause after this batch", "", job.stop || draft.next >= draft.total ? "disabled" : "") : ready ? b("iv-review", reviewLabel, requiresReview ? "primary iv-review-action" : "primary", requiresReview ? 'aria-describedby="iv-pending-review"' : "") : b("iv-resume", "Resume coding")}
      ${job ? "" : b("iv-discard", "Discard draft", "plain")}</section>`;
  }
  if (active === "iv-step-codebook")
    return frame(codebookSetup(d, s, book, reviewPanel));
  return frame(interviewApplication(d, s, { shared, reviewPanel, activity }));
}
// Every new batch operation previews its scope before any text is sent.
function codingScope(
  d,
  state,
  sample,
  resuming,
  request,
  api,
  title,
  secondLook,
) {
  const draft = resuming ? state.draft : null;
  const source = state.source;
  // An explicit chat request supplies its own scope; a paused job already owns its scope.
  const choiceKey =
    !resuming && !request
      ? JSON.stringify([
          source,
          sample ? "sample" : secondLook ? "missed" : "apply",
        ])
      : null;
  const savedChoice = choiceKey && state.scopeChoices?.[choiceKey];
  const previousAll = savedChoice?.allSources;
  const collectionChanged =
    previousAll &&
    (previousAll.length !== d.sources.length ||
      d.sources.some((name) => !previousAll.includes(name)));
  const chosenScope =
    request?.scope ?? (collectionChanged ? "selected" : savedChoice?.scope);
  const scope =
    d.sources.length > 1 && ["all", "selected"].includes(chosenScope)
      ? chosenScope
      : sample && !chosenScope && d.sources.length > 1
        ? "selected"
        : "current";
  const initialSources = new Set(
    request?.sources ??
      (collectionChanged ? previousAll : savedChoice?.sources) ?? [source],
  );
  let customFocus = savedChoice?.focus;
  const requestedIds = request?.passageIds ? new Set(request.passageIds) : null;
  const lists = new Map(d.sources.map((name) => [name, []]));
  const ordinals = transcriptOrdinals(d.passages);
  const { included, questions } = questionsForLinks(
    d,
    d.passages.filter((p) => !p.parent),
  );
  for (const p of d.passages) {
    const list = lists.get(p.source);
    if (!list) continue;
    if (p.parent && !requestedIds?.has(p.id)) continue;
    const original = p.parent || p.id;
    if (included.has(original) && p.text.trim()) {
      const position = ordinals.get(original);
      if (p.parent && questions.has(original))
        questions.set(p.id, questions.get(original));
      list.push({ p, position });
    }
  }
  const activeLabels = approvedBook(d);
  const labelAllowance = sample
    ? Math.max(
        0,
        Math.min(
          discoveryLimit,
          codingLimits.inductiveLabels -
            (state.established ? activeLabels.length : sharedBook(d).length),
        ),
      )
    : 0;
  const manualPicks = new Map(savedChoice?.picks || []);
  const sampleLimit = (sources) => Math.max(10, sources.length);
  const currentSources = () => {
    if (draft) return draft.sources || [draft.source];
    if (val("iv-scope") === "all") return d.sources;
    if (val("iv-scope") === "selected")
      return [
        ...get("modalform").querySelectorAll("[name=iv-source-pick]:checked"),
      ].map((n) => n.value);
    return [source];
  };
  // Interleave selected passages so an early request can already see several voices.
  const selectedIds = () => {
    const groups = [
      ...get("modalform").querySelectorAll("[data-sample-source]"),
    ].map((group) =>
      [...group.querySelectorAll("[name=iv-example]:checked")].map(
        (n) => n.value,
      ),
    );
    if (!sample) return groups.flat();
    const ids = [];
    for (let i = 0; groups.some((group) => i < group.length); i++)
      for (const group of groups) if (i < group.length) ids.push(group[i]);
    return ids;
  };
  const pickerId = sample ? "iv-sample-pick" : "iv-run-pick";
  const choice = askForm(
    title,
    (secondLook
      ? "<p>The bot rereads passages with and without labels. It checks each possible addition against the answer and the codebook before showing it to you. A check may find none. Your existing coding stays in place.</p>"
      : "") +
      `<p>The university Data bot will receive ${sample ? "the passages you select and your existing labels" : "the included passages you select and your shared codebook"}. ${sample ? "Review the labels before adding them to your codebook. Passage coding comes in step 3." : "Review its suggestions before applying them to passages."}</p>` +
      (sample
        ? `<p>${labelAllowance ? "The bot can suggest up to " + labelAllowance + " new labels in this sample." : "Your codebook has reached the bot’s limit for discovering new labels. You can compare the selected passages with your existing labels."} One label can fit several passages.</p>` +
          (state.established
            ? "<p>If you accept a new label, it joins your shared codebook. You will then need to check all interviews again so each has been assessed using the same labels.</p>"
            : "")
        : "<p>The bot can only use approved labels. A passage may receive no label.</p><details><summary>See the " +
          activeLabels.length +
          (activeLabels.length === 1 ? " approved label" : " approved labels") +
          "</summary>" +
          labelList(d, activeLabels) +
          "</details>") +
      (!sample && d.coding?.questionLinks?.length
        ? "<p>Your confirmed question links limit which labels the bot can use, even if you leave out the interviewer’s wording.</p>"
        : "") +
      (!resuming && d.sources.length > 1
        ? formselect(
            "iv-scope",
            "Which interviews should the bot use?",
            [
              ["current", "Current interview · " + source],
              ["selected", "Choose interviews"],
              ["all", "All " + d.sources.length + " interviews"],
            ],
            scope,
          ) +
          '<fieldset id="iv-pick-sources" hidden><legend>Select interviews</legend>' +
          d.sources
            .map(
              (name) =>
                `<label class="tick"><input type="checkbox" name="iv-source-pick" value="${esc(name)}" ${initialSources.has(name) ? "checked" : ""}>${esc(name)}</label>`,
            )
            .join("") +
          "</fieldset>"
        : "") +
      '<div id="iv-scope-summary"></div>' +
      (!resuming
        ? (sample
            ? '<small>The starting sample draws from different parts of the interviews. Tick or untick passages to choose what to send.</small><div class="iv-pick" id="iv-sample-pick"></div>'
            : '<details><summary>Choose passages for this coding run</summary><div class="iv-pick" id="iv-run-pick"></div></details>') +
          '<small id="iv-sample-count" role="status"></small>'
        : "") +
      (!resuming && questions.size
        ? '<div id="iv-question-context" hidden><label class="tick"><input type="checkbox" id="iv-use-questions" ' +
          (savedChoice?.includeQuestions === false ? "" : "checked") +
          ">Include the preceding interviewer questions as context</label><details><summary>See which questions will accompany the answers</summary><small>Only a selected answer can be coded or quoted. Untick the option above to send answers alone.</small><div data-question-examples></div></details></div>"
        : "") +
      (!resuming
        ? '<label>What should the bot look for? (optional)<input id="iv-focus" maxlength="' +
          focusLimit +
          '" value="' +
          esc(
            customFocus ??
              (d.coding?.focus === d.coding?.projectFocusAtCoding
                ? api.focus()
                : d.coding?.focus || api.focus()),
          ) +
          '"></label>'
        : "") +
      (choiceKey
        ? "<small>Closing this window saves your selection. Only sending it starts a bot request.</small>"
        : ""),
    () => {
      const sources = currentSources();
      if (!sources.length) throw Error("Choose at least one interview.");
      const ids = draft ? draft.ids : selectedIds();
      if (!draft && !ids.length)
        throw Error(
          sample
            ? "Select at least one passage for developing labels."
            : "Select at least one passage to code.",
        );
      if (
        sample &&
        !draft &&
        (!ids.length || ids.length > sampleLimit(sources))
      )
        throw Error(
          "Choose between 1 and " + sampleLimit(sources) + " passages.",
        );
      // A user may untick all the passages for an interview in the initial sample.
      const selected = ids && new Set(ids);
      const used =
        !draft && selected
          ? sources.filter((name) =>
              lists.get(name).some(({ p }) => selected.has(p.id)),
            )
          : sources;
      if (
        val("iv-scope") === "selected" &&
        used.length < (request?.minimum || 1)
      )
        throw Error(
          sample
            ? "Select passages from both interviews, or change the interview choice above."
            : "Tick both interviews, or change the interview choice above.",
        );
      if (choiceKey && state.scopeChoices) {
        delete state.scopeChoices[choiceKey];
        if (!Object.keys(state.scopeChoices).length) delete state.scopeChoices;
      }
      return {
        sources: used,
        ids,
        withQuotations:
          requestedIds &&
          selected &&
          d.passages.some((p) => p.parent && selected.has(p.id)),
        includeQuestions: !!get("iv-use-questions")?.checked,
        focus: val("iv-focus").trim(),
      };
    },
    sample
      ? "Send selected passages"
      : secondLook
        ? "Check selected passages"
        : "Send to bot for coding",
    async () => {
      if (botSession()) return true;
      // A session may expire while the student chooses passages. Restore
      // this exact selection and let them explicitly send after unlocking.
      await api.ensureAccess(title);
      return false;
    },
  );
  function countSample() {
    const groups = [...get(pickerId).querySelectorAll("[data-sample-source]")];
    const count = groups.reduce(
      (sum, group) => sum + group.querySelectorAll(":checked").length,
      0,
    );
    const represented = groups.filter((group) =>
      group.querySelector(":checked"),
    ).length;
    const preview = get("iv-question-context");
    if (preview) showQuestionPreview(preview, selectedIds(), questions);
    get("iv-sample-count").textContent =
      `${count} passages selected from ${represented} of ${groups.length} interviews${sample ? " (up to " + sampleLimit(currentSources()) + " passages)" : ""}.`;
  }
  function redraw() {
    const picker = get("iv-pick-sources");
    if (picker) picker.hidden = val("iv-scope") !== "selected";
    const sources = currentSources();
    const names = sources.map(esc).join(", ");
    const items = sources.reduce(
      (sum, name) => sum + (lists.get(name)?.length || 0),
      0,
    );
    get("iv-scope-summary").innerHTML = draft
      ? `<p>Resume the saved ${sample ? "sample" : "coding"} for <strong>${names}</strong>. ${draft.next} of ${draft.total} batches are complete.</p>`
      : `<p>${sources.length ? "<strong>" + names + "</strong> · " + items + (requestedIds ? " passages available for coding" : " original passages available for coding") : "Select the interviews to include."}</p>`;

    if (
      request?.prompt &&
      val("iv-scope") === "selected" &&
      sources.length < (request.minimum || 1)
    ) {
      const prompt = document.createElement("p");
      prompt.textContent = request.prompt;
      get("iv-scope-summary").append(prompt);
    }
    if (!get(pickerId)) return;
    const defaults =
      requestedIds ??
      new Set(
        sample
          ? balancedSample(
              d,
              sources,
              sources.length > 1 ? sampleLimit(sources) : 6,
            )
          : sources.flatMap((name) => lists.get(name).map(({ p }) => p.id)),
      );
    get(pickerId).innerHTML = sources
      .map(
        (name) =>
          `<fieldset data-sample-source="${esc(name)}"><legend>${esc(name)}</legend>` +
          lists
            .get(name)
            .map(
              ({ p, position }) =>
                `<label class="tick" title="${esc(p.text.slice(0, 300))}"><input name="iv-example" type="checkbox" value="${esc(p.id)}" ${(manualPicks.get(p.id) ?? defaults.has(p.id)) ? "checked" : ""}>Passage ${position} · ${esc(p.text.slice(0, 104))}</label>`,
            )
            .join("") +
          "</fieldset>",
      )
      .join("");
    countSample();
  }
  redraw();
  const form = get("modalform");
  function rememberChoice() {
    if (!choiceKey || api.current() !== d) return;
    const scope = val("iv-scope") || "current";
    (state.scopeChoices ||= {})[choiceKey] = {
      scope,
      sources: [...form.querySelectorAll("[name=iv-source-pick]:checked")].map(
        (n) => n.value,
      ),
      ...(scope === "all" && { allSources: [...d.sources] }),
      picks: [...manualPicks],
      ...(customFocus !== undefined && { focus: customFocus }),
      includeQuestions: get("iv-use-questions")?.checked,
    };
    api.saveSoon();
  }
  form.addEventListener("input", (event) => {
    if (event.target.id === "iv-focus") {
      customFocus = event.target.value;
      rememberChoice();
    }
  });
  form.addEventListener("change", (event) => {
    if (
      event.target.id === "iv-scope" ||
      event.target.name === "iv-source-pick"
    )
      redraw();
    if (event.target.name === "iv-example") {
      manualPicks.set(event.target.value, event.target.checked);
      countSample();
    }
    rememberChoice();
  });
  return choice;
}
export async function interviewAction(act, el, d, api) {
  const s = interviews(d),
    ps = d.passages.filter((p) => p.source === s.source);
  const refresh = (persist = true) => {
    const pending = jobs.get(d);
    if (pending && pending.draft !== s.draft) {
      pending.stop = true;
      jobs.delete(d);
      if (s.draft && s.draft.next < s.draft.total)
        s.draft.error =
          "Your edits are saved. Resume coding to continue with your changes.";
    }
    if (persist && act !== "iv-select" && act !== "iv-source") api.checkpoint();
    if (api.current() === d) api.render();
  };
  const savedDraft = d.coding?.bookDraft;
  const origin = codebookDraftStrategy(d, s);
  if (act === "iv-change-strategy" || act === "iv-method") {
    if (act === "iv-change-strategy") {
      choosingStrategy.add(d);
      refresh(false);
      const picker = get("iv-step-codebook");
      (
        picker?.querySelector('[data-act="iv-method"][aria-pressed="true"]') ||
        picker?.querySelector('[data-act="iv-method"]')
      )?.focus({ preventScroll: true });
    } else {
      const path = el.dataset.method;
      if (!Object.hasOwn(strategyNames, path)) return;
      // Older manual drafts have no record of the strategy they belong to.
      if (savedDraft?.method === "manual" && !savedDraft.strategy)
        savedDraft.strategy = origin;
      s.setupPath = path;
      choosingStrategy.delete(d);
      refresh();
      get("iv-step-codebook")
        ?.querySelector('[data-act="iv-change-strategy"]')
        ?.focus({ preventScroll: true });
    }
    return;
  }
  const newPath =
    act === "iv-enterbook"
      ? el.dataset.method
      : act === "iv-sample"
        ? "inductive"
        : act === "iv-book"
          ? "deductive"
          : "";
  if (newPath && s.draft && !s.draft.sample)
    throw Error(
      "Review or discard the current coding draft in Step 3 before starting a new codebook draft.",
    );
  if (newPath && origin && newPath !== origin) {
    if (interviewActivity(d) || pendingCodebookExtraction(d))
      throw Error(
        "The Data bot is still working. You can start a new draft when it finishes.",
      );
    if (
      act !== "iv-enterbook" &&
      (!(await api.ensureAccess(
        act === "iv-sample"
          ? "Suggest labels from selected passages"
          : "Extract labels from a codebook",
      )) ||
        api.current() !== d)
    )
      return;
    const sample = s.draft?.sample ? s.draft : null;
    const hasWork =
      sample ||
      savedDraft.method === "upload" ||
      savedDraft.entries.length > 1 ||
      savedDraft.categories?.length ||
      savedDraft.entries.some((e) => e.label.trim() || e.definition.trim());
    if (
      hasWork &&
      !(await askForm(
        "Replace your unfinished " + origin + " draft?",
        "<p>Starting a new draft will discard the unapproved " +
          origin +
          " draft. Your approved codebook and the labels already applied to passages are kept.</p>",
        () => true,
        "Discard draft and continue",
      ))
    )
      return;
    if (
      api.current() !== d ||
      savedDraft !== d.coding?.bookDraft ||
      sample !== (s.draft?.sample ? s.draft : null)
    )
      return;
    if (sample) {
      delete s.draft;
      pruneEmptyQuotations(d);
    } else delete d.coding.bookDraft;
    s.setupPath = newPath;
    refresh();
  }
  if (
    s.draft &&
    ![
      "iv-source",
      "iv-select",
      "iv-manual",
      "iv-excerpt",
      "iv-editbook",
      "iv-categories",
      "iv-stop",
      "iv-resume",
      "iv-review",
      "iv-discard",
    ].includes(act)
  )
    throw Error("Finish reviewing or discard the current draft first.");
  function changed(names = [s.source]) {
    s.done = s.done.filter((name) => !names.includes(name));
    s.finished = false;
  }
  if (act === "iv-source" || act === "iv-select") {
    if (act === "iv-source") {
      const source = d.sources[Number(el.dataset.index)];
      if (!source) return;
      selectInterviewSource(d, source);
    } else {
      s.passage = el.dataset.id;
    }
    refresh(false);
    if (act === "iv-source") revealInterviewBookmark();
    const selector =
      act === "iv-source"
        ? `[data-act="iv-source"][data-index="${Number(el.dataset.index)}"]`
        : `[data-act="iv-select"][data-id="${CSS.escape(el.dataset.id)}"]`;
    document.querySelector(selector)?.focus({ preventScroll: true });
    return;
  }
  if (d.coding?.bookDraft && act === "iv-sample")
    throw Error(
      "Review or discard your codebook draft before asking for new labels.",
    );
  if (
    pendingCodebookExtraction(d) &&
    ["iv-sample", "iv-enterbook"].includes(act)
  )
    throw Error(
      "The Data bot is reading your codebook. Reopen the extraction to check its progress.",
    );
  if (
    act === "iv-reviewbook" ||
    (["iv-review", "iv-resume"].includes(act) && s.draft?.sample)
  ) {
    if (origin && (s.setupPath !== origin || choosingStrategy.has(d))) {
      s.setupPath = origin;
      choosingStrategy.delete(d);
      refresh();
    }
  }
  if (act === "iv-question-links") return manageQuestionLinks(d, api, refresh);
  if (act === "iv-inclusion") {
    const originals = transcriptIndex(ps).originals;
    const apply = await chooseCodingPassages(originals, s.source);
    if (!apply || api.current() !== d) return;
    if (apply()) {
      if (!codingSelection(originals).has(s.passage)) s.passage = null;
      changed();
      refresh();
    }
    return;
  }
  if (act === "iv-add") return api.add();
  if (act === "iv-establish") {
    establish(d);
    refresh();
    api.openApplication();
    return;
  }
  if (act === "iv-categories") return manageCategories(d, api, refresh);
  if (act === "iv-editbook") return manageLabels(d, api, refresh);
  if (["iv-book", "iv-enterbook", "iv-reviewbook"].includes(act)) {
    const manual = d.coding?.bookDraft
      ? d.coding.bookDraft.method === "manual"
      : act === "iv-enterbook";
    const title = manual
      ? "Enter your codebook labels"
      : "Extract labels from a codebook";
    if (act === "iv-book" && !d.coding?.bookDraft) {
      if (!(await api.ensureAccess(title)) || api.current() !== d) return;
    }
    if (newPath && (newPath !== s.setupPath || choosingStrategy.has(d))) {
      s.setupPath = newPath;
      choosingStrategy.delete(d);
      refresh();
    }
    const previous = JSON.stringify(approvedBook(d));
    modal(
      title,
      codingControls(d, { mode: "deductive", standalone: true, manual }),
    );
    bindCodingControls(
      d,
      api.extract,
      () => {
        const approved = approvedBook(d);
        establish(d, approved);
        s.method = manual && s.setupPath === "inductive" ? "inductive" : "book";
        if (JSON.stringify(approved) !== previous) changed(d.sources);
        get("dialog").close();
        refresh();
        api.openApplication();
        notice(
          approved.length +
            (approved.length === 1 ? " label approved." : " labels approved.") +
            " Choose how to apply your labels.",
        );
      },
      () => refresh(),
      api.ensureAccess,
      api.remapPreviousLabels,
    );
    return;
  }
  if (act === "iv-manual" || act === "iv-excerpt") {
    return editPassageLabels(
      d,
      s,
      eligibleTranscript(ps),
      api,
      refresh,
      act === "iv-excerpt" ? el.dataset : null,
    );
  }
  if (act === "iv-done") {
    if (!s.established || !approvedBook(d).length)
      throw Error(
        "Approve your codebook in step 2 before checking the interview.",
      );
    const ok = await askForm(
      "Finish checking this interview?",
      "<p>Confirm that you have checked the included passages in <strong>" +
        esc(s.source) +
        "</strong>. Passages without a suitable label can remain uncoded.</p>",
      () => true,
      "Mark as checked",
    );
    if (!ok) return;
    finishInterview(d);
    const next = d.sources.find((source) => !s.done.includes(source));
    if (next) selectInterviewSource(d, next);
    refresh();
    const target = next
      ? `[data-act="iv-source"][data-index="${d.sources.indexOf(next)}"]`
      : '[data-act="iv-finish"]';
    document.querySelector(target)?.focus();
    return;
  }
  if (act === "iv-finish") return api.finish();
  if (act === "iv-stop") {
    const job = jobs.get(d);
    if (job) job.stop = true;
    refresh(false);
    return;
  }
  if (act === "iv-discard") {
    if (
      !(await askForm(
        "Discard these suggestions?",
        "<p>Your previously accepted coding will be kept.</p>",
        () => true,
        "Discard draft",
      ))
    )
      return;
    delete s.draft;
    pruneEmptyQuotations(d);
  }
  if (["iv-sample", "iv-auto", "iv-second-look", "iv-resume"].includes(act)) {
    if (jobs.has(d)) return;
    const source = s.source;
    const sample = act === "iv-resume" ? s.draft.sample : act === "iv-sample";
    if (!sample && (!s.established || !approvedBook(d).length))
      throw Error("Confirm the shared labels before coding a whole interview.");
    const resuming = act === "iv-resume";
    const initialDraft = s.draft;
    const secondLook = resuming
      ? initialDraft.reviewPass === "missed"
      : act === "iv-second-look";
    const title = secondLook
      ? "Check for missed labels"
      : sample
        ? "Suggest labels from selected passages"
        : applyCodebookTitle(d);
    if (
      !(await api.ensureAccess(title)) ||
      api.current() !== d ||
      s.source !== source ||
      s.draft !== initialDraft ||
      jobs.has(d)
    )
      return;
    const selection = await codingScope(
      d,
      s,
      sample,
      resuming,
      el.scopeRequest,
      api,
      title,
      secondLook,
    );
    if (
      !selection ||
      api.current() !== d ||
      s.source !== source ||
      s.draft !== initialDraft ||
      jobs.has(d)
    )
      return;
    if (!resuming) {
      if (sample) {
        s.setupPath = "inductive";
        choosingStrategy.delete(d);
      }
      if (sample && !s.established) s.method = "inductive";
      d.coding = {
        ...d.coding,
        focus: selection.focus,
        projectFocusAtCoding: api.focus(),
      };
      s.draft = {
        source: s.source,
        sources: selection.sources,
        sample,
        ...(secondLook ? { reviewPass: "missed" } : {}),
        originalOnly: !selection.withQuotations,
        includeQuestions: selection.includeQuestions,
        ids: selection.ids,
        next: 0,
        matches: [],
        total: 0,
      };
    }
    const draft = s.draft,
      sources = draft.sources || [draft.source];
    const scoped = d.passages.filter((p) => sources.includes(p.source));
    const byId = new Map(scoped.map((p) => [p.id, p]));
    const localQuestions = questionsForLinks(
      d,
      scoped.filter((p) => !p.parent),
    ).questions;
    const questionFor = (id) => localQuestions.get(byId.get(id)?.parent || id);
    if (!resuming && !sample && d.coding?.questionLinks?.length) {
      const vocabulary = approvedBook(d);
      draft.categoryLinks = Object.fromEntries(
        draft.ids.flatMap((id) => {
          const link = questionLink(d, questionFor(id), vocabulary);
          return link ? [[id, link]] : [];
        }),
      );
    }
    const batches = interviewBatches(
      d,
      draft.sources || draft.source,
      draft.ids,
      draft.originalOnly,
      secondLook,
      draft.categoryLinks,
    );
    const excerpts = new Map();
    for (const p of scoped)
      if (p.parent) {
        if (!excerpts.has(p.parent)) excerpts.set(p.parent, []);
        excerpts.get(p.parent).push(p);
      }
    draft.total = batches.length;
    draft.error = "";
    const job = { stop: false, draft };
    jobs.set(d, job);
    refresh(false);
    try {
      await api.checkpoint();
      while (
        s.draft === draft &&
        draft.next < batches.length &&
        !job.stop &&
        api.current() === d
      ) {
        const batch = batches[draft.next];
        const link = draft.categoryLinks?.[batch[0].passageId];
        const guide = guideForQuestionCategory(
          draftGuide(d, sample, draft.matches),
          link,
        );
        const verificationState = secondLook
          ? {
              pending: draft.verifying?.suggestions,
              unresolved: draft.verifying?.unresolved,
              checkpoint: async (suggestions, rejected, unresolved = []) => {
                if (s.draft !== draft || api.current() !== d)
                  throw Error("The active coding draft changed.");
                const excluded = { ...draft.verifying?.excluded };
                for (const [kind, count] of Object.entries(rejected))
                  excluded[kind] = (excluded[kind] || 0) + count;
                draft.verifying = { suggestions, excluded, unresolved };
                await api.checkpoint();
                if (s.draft !== draft || api.current() !== d)
                  throw Error("The active coding draft changed.");
                refresh(false);
              },
            }
          : undefined;
        const result =
          link && !guide.vocabulary.length
            ? []
            : await api.code(
                {
                  guide,
                  passages: batch.map(
                    ({
                      id,
                      passageId,
                      source,
                      text,
                      codes,
                      declinedCodes,
                    }) => ({
                      ...(declinedCodes?.length ? { declinedCodes } : {}),
                      ...(draft.includeQuestions && questionFor(passageId)
                        ? { precedingQuestion: questionFor(passageId) }
                        : {}),
                      id,
                      source,
                      text,
                      codes,
                    }),
                  ),
                },
                verificationState,
              );
        if (s.draft !== draft || api.current() !== d) break;
        const excluded = (draft.excluded ||= {});
        if (draft.verifying) {
          const dropped = Math.max(
            0,
            draft.verifying.suggestions.length -
              result.filter((row) => !row?.needsCategory).length,
          );
          const counts = { ...draft.verifying.excluded, evidence: dropped };
          for (const [kind, count] of Object.entries(counts)) {
            if (!count) continue;
            excluded[kind] = (excluded[kind] || 0) + count;
            draft.skipped = (draft.skipped || 0) + count;
          }
          delete draft.verifying;
        }
        const { assignments, unresolved } = splitCategorySuggestions(
          result,
          batch,
          guide,
        );
        if (unresolved.length) {
          const saved = (draft.unresolved ||= []);
          const keys = new Set(saved.map(reviewCategoryKey));
          for (const row of unresolved) {
            const item = {
              ...row,
              id: batch.find((p) => p.id === row.id).passageId,
            };
            if (!keys.has(reviewCategoryKey(item))) {
              saved.push(item);
              keys.add(reviewCategoryKey(item));
            }
          }
        }
        const validated = reviewedMatches(assignments, batch, guide, excluded);
        const found = validated.filter(
          (m) => !coveredByQuotation(m, byId.get(m.id), excerpts.get(m.id)),
        );
        excluded.duplicate =
          (excluded.duplicate || 0) + validated.length - found.length;
        draft.skipped =
          (draft.skipped || 0) + assignments.length - found.length;
        draft.matches.push(...found);
        draft.next++;
        await api.checkpoint();
        refresh(false);
      }
    } catch (e) {
      if (api.current() === d)
        draft.error = e.message + " Choose Resume coding to retry this batch.";
    } finally {
      if (jobs.get(d) === job) jobs.delete(d);
      if (api.current() === d) await api.checkpoint();
      refresh(false);
    }
    return;
  }
  if (act === "iv-review") {
    const draft = s.draft,
      guide = draftGuide(d, draft.sample);
    const sources = draft.sources || [draft.source];
    const sourcePassages = new Map(sources.map((source) => [source, []]));
    for (const p of d.passages) sourcePassages.get(p.source)?.push(p);
    const positions = transcriptOrdinals(d.passages);
    const secondLook = draft.reviewPass === "missed";
    const current = secondLook
      ? new Map(
          secondLookPassages(
            [...sourcePassages.values()].flat(),
            guide.vocabulary,
          ).map((p) => [p.id, p]),
        )
      : null;
    const effective = (p) => current?.get(p.id) || p;
    const targets = [];
    const selectedIds = draft.ids && new Set(draft.ids);
    for (const list of sourcePassages.values()) {
      list.forEach((p) => {
        if (
          (!draft.originalOnly || !p.parent) &&
          (!selectedIds || selectedIds.has(p.id))
        )
          targets.push(p);
      });
    }
    const reviewExcluded = {};
    const parentById = new Map(targets.map((p) => [p.id, p]));
    const children = new Map();
    for (const p of d.passages) {
      if (!p.parent || !parentById.has(p.parent)) continue;
      if (!children.has(p.parent)) children.set(p.parent, []);
      children.get(p.parent).push(p);
    }
    const effectiveTargets = targets.map(effective);
    const { ordinary, decisions, omitted } = prepareCategoryReview(
      draft,
      guide,
      effectiveTargets,
    );
    const matches = checkedCollectedSuggestions(
      ordinary,
      effectiveTargets,
      guide,
      reviewExcluded,
    ).filter((m) => {
      if (!coveredByQuotation(m, parentById.get(m.id), children.get(m.id)))
        return true;
      reviewExcluded.duplicate = (reviewExcluded.duplicate || 0) + 1;
      return false;
    });
    const styles = labelAppearance(
      d,
      matches.map((m) => m.code),
    );
    const byPassage = new Map();
    matches.forEach((m, index) => {
      if (!byPassage.has(m.id)) byPassage.set(m.id, []);
      byPassage.get(m.id).push({ m, index });
    });
    const key = (id, code) => JSON.stringify([id, code]);
    const questions = draft.includeQuestions
      ? questionsForLinks(
          d,
          [...sourcePassages.values()].flat().filter((p) => !p.parent),
        ).questions
      : new Map();
    const entriesByLabel = new Map(guide.vocabulary.map((e) => [e.label, e]));
    const decisionsByPassage = new Map();
    for (const [i, row] of decisions.entries()) {
      if (!decisionsByPassage.has(row.id)) decisionsByPassage.set(row.id, []);
      decisionsByPassage.get(row.id).push(i);
    }
    const explicitRejections = new Set(draft.rejected || []);
    const rejected = new Set(explicitRejections),
      accepted = new Set(draft.accepted || []);
    for (const m of matches) {
      const id = key(m.id, m.code);
      if (secondLook && !accepted.has(id)) rejected.add(id);
    }
    const manual = new Set(draft.manual || []);
    const book =
      s.established || !draft.sample ? approvedBook(d) : sharedBook(d);
    const rows = draft.sample
      ? sampleLabels(matches, book, draft.labelEdits)
      : [];
    const canAdd = (p, label) =>
      !effective(p).codes.includes(label) &&
      !(byPassage.get(p.id) || []).some(({ m }) => m.code === label);
    const emptySample = draft.sample && !rows.length && !book.length;
    const requiresReview = draft.sample
      ? rows.length > 0
      : matches.length > 0 || decisions.length > 0;
    const repeats =
      (draft.excluded?.duplicate || 0) + (reviewExcluded.duplicate || 0);
    const otherExcluded =
      (draft.skipped || 0) +
      omitted +
      ordinary.length -
      matches.length -
      repeats;
    const reasons = [
      [
        "label",
        "label missing, outside the approved list or missing its category",
      ],
      ["quote", "quotation missing from the selected passage"],
      ["passage", "passage outside this selection"],
      ["capacity", "code limit reached"],
      ["declined", "assignment previously declined"],
      [
        "evidence",
        "second reading could not establish the full meaning of the label",
      ],
    ]
      .map(([kind, description]) => {
        const count =
          (draft.excluded?.[kind] || 0) + (reviewExcluded[kind] || 0);
        return count ? count + " · " + description : "";
      })
      .filter(Boolean);
    const alreadyCoded = targets.filter(
      (p) => effective(p).codes.length,
    ).length;
    const proposalLabel = (m) => {
      if (draft.sample)
        return (
          "<span data-preview-code>" +
          chip(m.code, styles) +
          "</span><small data-preview-meaning>" +
          esc(m.definition) +
          "</small>"
        );
      const entry = entriesByLabel.get(m.code);
      return chip(entry ? fullCodePath(entry) : m.code, styles, m.code);
    };
    const groupHtml = new Map(sources.map((source) => [source, []]));
    targets.forEach((p, target) => {
      const items = byPassage.get(p.id) || [];
      const choices = decisionsByPassage.get(p.id) || [];
      const linked = draft.categoryLinks?.[p.id];
      groupHtml.get(p.source).push(
        '<section class="iv-review-passage"><strong>Passage ' +
          positions.get(p.id) +
          "</strong>" +
          (linked
            ? "<p><small>" +
              (linked.valid
                ? "Linked category: "
                : "Linked category unavailable: ") +
              esc(linked.category) +
              "</small></p>"
            : "") +
          items
            .map(({ m, index }) => {
              const evidence = `<span><small>Passage ${positions.get(m.id)}</small>${proposalLabel(m)}<q>${esc(m.quote)}</q><small>${esc(m.reason)}</small></span>`;
              if (draft.sample)
                return `<div class="iv-match" data-preview-match="${index}">${evidence}</div>`;
              return `<label class="iv-match"><input type="checkbox" name="iv-match" value="${index}" ${rejected.has(key(m.id, m.code)) ? "" : "checked"}>${evidence}</label>`;
            })
            .join("") +
          choices
            .map((index) => {
              const row = decisions[index];
              return (
                '<div class="iv-category-decision"><label><strong>' +
                esc(row.code) +
                '</strong> · Which category fits?<select data-category-choice="' +
                index +
                '"><option value="">Leave uncoded</option>' +
                row.options
                  .map(
                    (e) =>
                      '<option value="' +
                      esc(e.label) +
                      '"' +
                      (row.choice === e.label ? " selected" : "") +
                      ">" +
                      esc(fullCodePath(e)) +
                      "</option>",
                  )
                  .join("") +
                "</select></label><q>" +
                esc(row.quote) +
                "</q></div>"
              );
            })
            .join("") +
          (items.length || choices.length ? "" : "<p>No suggested label.</p>") +
          '<details data-review-passage="' +
          target +
          '"><summary>Read full passage' +
          (!draft.sample && book.length ? " and check for missed labels" : "") +
          "</summary>" +
          (questions.has(p.parent || p.id)
            ? "<p><small>Interviewer question supplied as context</small><br>" +
              esc(questions.get(p.parent || p.id)) +
              "</p>"
            : "") +
          "<blockquote>" +
          esc(p.text) +
          "</blockquote>" +
          (effective(p).codes.length
            ? "<p>Already applied: " +
              effective(p)
                .codes.map((label) => chip(label, styles))
                .join(" ") +
              "</p>"
            : "") +
          (draft.sample ? "" : "<div data-missed-labels></div>") +
          "</details></section>",
      );
    });
    modal(
      draft.sample
        ? "Review draft labels"
        : secondLook
          ? "Review possible missed labels"
          : "Review the suggested coding",
      (requiresReview
        ? interviewReviewNotice(
            draft.sample
              ? "Choose which labels to add to your codebook."
              : "Check the proposed labels against the passages. Confirm only the matches you accept.",
            "iv-review-in-dialog",
          )
        : "") +
        `<p>${draft.sample ? rows.length + " suggested " + (rows.length === 1 ? "label" : "labels") : matches.length + " proposed assignments"} across ${byPassage.size} of ${targets.length} passages in ${sources.length === 1 ? "<strong>" + esc(sources[0]) + "</strong>" : sources.length + " interviews"}.</p>` +
        (draft.sample
          ? sampleLabelEditor(rows, styles)
          : secondLook
            ? "<p>Tick only additions whose meaning is supported by the quotation. You can finish with none selected. Finishing applies the ticked labels and records the other suggestions as declined for these passages. Closing this window leaves the draft open.</p>"
            : "<p>Untick any label the answer does not support. Open <strong>Read full passage</strong> to add a missed label, including where the bot suggested none.</p>") +
        (decisions.length
          ? "<p>" +
            decisions.length +
            " category " +
            (decisions.length === 1 ? "choice needs" : "choices need") +
            " your review. Read the quotation and choose a category only when the evidence supports it. Close this window to decide later. If you finish with ‘Leave uncoded’, the passage keeps its existing labels.</p>"
          : "") +
        (repeats
          ? `<p>${repeats} repeated label suggestions were left out because the coding already exists or the same assignment was suggested twice.</p>`
          : "") +
        (otherExcluded > 0
          ? `<p>${otherExcluded} additional suggestions were left out during checks on quotations, labels and coding limits.</p>${reasons.length ? "<ul>" + reasons.map((reason) => "<li>" + reason + "</li>").join("") + "</ul>" : ""}`
          : "") +
        (!decisions.length && !matches.length && !repeats && !otherExcluded
          ? "<p>The bot returned no new matches. Read the passages below. " +
            (draft.sample
              ? "Try another sample or enter labels manually."
              : "You can add any shared labels you think fit.") +
            "</p>"
          : "") +
        (!matches.length && alreadyCoded
          ? `<p>${alreadyCoded} of the ${targets.length} passages already have labels. Open a passage to see its existing coding.</p>`
          : "") +
        [...groupHtml]
          .map(
            ([source, entries]) =>
              `<section data-review-source="${esc(source)}"><h3>${esc(source)}</h3>${entries.join("") || "<p>No passages were in this sample.</p>"}</section>`,
          )
          .join("") +
        '<small role="status" data-iv-storage>' +
        esc(api.status()) +
        "</small>",
      async () => {
        if (s.draft !== draft || api.current() !== d)
          throw Error("Reopen the current draft before approving it.");
        if (emptySample) {
          delete s.draft;
          pruneEmptyQuotations(d);
          await api.checkpoint();
          refresh(false);
          notice(
            "No labels were proposed for this sample. Try other passages or enter labels manually.",
          );
          return;
        }
        if (draft.sample) {
          const vocabulary = reviewVocabulary(book, rows);
          const bookChanged =
            !s.established ||
            JSON.stringify(vocabulary) !== JSON.stringify(book);
          establish(d, vocabulary);
          if (bookChanged) changed(d.sources);
          delete s.draft;
          pruneEmptyQuotations(d);
          await api.checkpoint();
          refresh(false);
          api.openApplication();
          notice(
            vocabulary.length +
              (vocabulary.length === 1
                ? " label approved."
                : " labels approved.") +
              " Choose how to apply your labels in step 3.",
          );
          return;
        }
        const picked = matches.filter(
          (match) => !rejected.has(key(match.id, match.code)),
        );
        for (const row of decisions) {
          const selected = row.options.find(
            (entry) => entry.label === row.choice,
          );
          if (
            selected &&
            !picked.some((m) => m.id === row.id && m.code === selected.label)
          ) {
            picked.push({
              id: row.id,
              code: selected.label,
              definition: selected.definition,
              quote: row.quote,
              reason: "Category confirmed by the student.",
            });
          }
        }
        if (picked.length) applyCodingBatch(d, picked, guide);
        if (rejected.size) {
          const entries = new Map(book.map((entry) => [entry.label, entry]));
          for (const match of matches) {
            if (
              (secondLook ? rejected : explicitRejections).has(
                key(match.id, match.code),
              ) &&
              entries.has(match.code)
            )
              rememberDeclinedLabels(parentById.get(match.id), [
                entries.get(match.code),
              ]);
          }
        }
        const appliedIds = new Set(picked.map((m) => m.id));
        let added = 0;
        for (const p of targets) {
          for (const { label } of book) {
            if (
              manual.has(key(p.id, label)) &&
              !p.codes.includes(label) &&
              canAdd(p, label)
            ) {
              p.codes = [...p.codes, label];
              p.reviewed = true;
              appliedIds.add(p.id);
              added++;
            }
          }
        }
        delete s.draft;
        pruneEmptyQuotations(d);
        if (appliedIds.size)
          changed([
            ...new Set(
              targets.filter((p) => appliedIds.has(p.id)).map((p) => p.source),
            ),
          ]);
        if (secondLook)
          api.recordWork("Checked for missed interview labels", [
            `Checked ${targets.length} ${targets.length === 1 ? "passage" : "passages"} across ${sources.length} ${sources.length === 1 ? "interview" : "interviews"}. Accepted ${picked.length} of ${matches.length + decisions.length} proposed assignments.`,
            ...(added
              ? [
                  `The reviewer also applied ${added} manual ${added === 1 ? "label" : "labels"}.`,
                ]
              : []),
          ]);
        await api.checkpoint();
        refresh(false);
        notice(
          secondLook && !appliedIds.size
            ? "Second look complete. No additional labels were applied."
            : picked.length +
                added +
                " label assignments applied. Check each interview before marking it as checked.",
        );
      },
      emptySample || secondLook
        ? "Finish review"
        : draft.sample
          ? "Use these labels"
          : "Apply reviewed coding",
    );
    const form = get("modalform");
    if (requiresReview) {
      const approve = form.querySelector('[type="submit"]');
      approve.classList.add("iv-review-action");
      approve.setAttribute("aria-describedby", "iv-review-in-dialog");
    }
    if (draft.sample)
      bindSampleLabelEditor(
        form,
        draft,
        rows,
        matches,
        () => {
          if (s.draft === draft) api.checkpoint();
        },
        () => {
          if (s.draft === draft) refresh(false);
        },
        styles,
      );
    for (const details of form.querySelectorAll(
      "[data-review-passage]:has([data-missed-labels])",
    )) {
      details.ontoggle = () => {
        if (!details.open || details.dataset.filled) return;
        details.dataset.filled = "true";
        const p = targets[Number(details.dataset.reviewPassage)];
        const choices = book
          .map(({ label }, i) =>
            canAdd(p, label)
              ? `<label class="tick"><input type="checkbox" name="iv-missed" value="${i}" ${manual.has(key(p.id, label)) ? "checked" : ""}>${chip(label, styles)}</label>`
              : "",
          )
          .join("");
        details.querySelector("[data-missed-labels]").innerHTML = choices
          ? "<fieldset><legend>Add a missed label</legend>" +
            choices +
            "</fieldset>"
          : "";
      };
    }
    form.onchange = (e) => {
      const input = e.target;
      if (input.matches("[data-category-choice]")) {
        const row = decisions[Number(input.dataset.categoryChoice)];
        if (
          !row ||
          (input.value && !row.options.some((e) => e.label === input.value))
        )
          return;
        row.choice = input.value;
        (draft.categoryChoices ||= {})[row.key] = row.choice;
      } else if (input.name === "iv-match") {
        const m = matches[Number(input.value)],
          id = key(m.id, m.code);
        if (input.checked) {
          rejected.delete(id);
          explicitRejections.delete(id);
          accepted.add(id);
        } else {
          rejected.add(id);
          explicitRejections.add(id);
          accepted.delete(id);
        }
        draft.rejected = [...explicitRejections];
        if (secondLook) draft.accepted = [...accepted];
      } else if (input.name === "iv-missed") {
        const p =
          targets[Number(input.closest("details").dataset.reviewPassage)];
        const id = key(p.id, book[Number(input.value)].label);
        if (input.checked) manual.add(id);
        else manual.delete(id);
        draft.manual = [...manual];
      } else return;
      api.checkpoint();
    };
    return;
  }
  refresh();
}
