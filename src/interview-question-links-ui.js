import { esc } from "./chart.js";
import { approvedBook } from "./coding.js";
import {
  codebookBranches,
  confirmQuestionLink,
  interviewQuestions,
  questionKey,
  questionLink,
} from "./interview-question-links.js";
import { formselect, get, modal } from "./ui.js";

const reach = ({ answers = 0, interviews = 0 } = {}) =>
  answers +
  (answers === 1 ? " answer in " : " answers in ") +
  interviews +
  (interviews === 1 ? " interview" : " interviews");

export function manageQuestionLinks(d, api, refresh) {
  const book = approvedBook(d);
  const paths = codebookBranches(book);
  let detectedByKey;
  let choices;
  const current = () => api.current() === d && !d.interviews.draft;

  modal(
    "Link questions to categories",
    "<p>Choose which codebook category the bot should use for an interview question. This link applies wherever the same wording occurs in this project. For a different wording, confirm another link. Leave a question unlinked if you use the same wording for different topics.</p>" +
      '<div id="iv-link-editor"></div><section aria-labelledby="iv-links-heading"><h3 id="iv-links-heading">Confirmed links</h3><div id="iv-link-list"></div></section>' +
      '<p id="iv-link-status" role="status"></p>',
    () => {
      if (!current())
        throw Error("Reopen the question links in the original project.");
      const text = selectedWording();
      confirmQuestionLink(d, text, get("iv-link-category").value, book);
      api.recordWork("Confirmed a question-to-category link", [
        get("iv-link-category").value,
      ]);
      refresh();
      draw();
      get("iv-link-status").textContent = "Link saved.";
      get("iv-link-question").focus();
      return false;
    },
    "Confirm link",
  );

  function selectedWording() {
    const choice = get("iv-link-question").value;
    return choice === "typed"
      ? get("iv-link-wording").value.trim()
      : choice
        ? choices[Number(choice)]
        : "";
  }

  function updateSelection(chooseCategory) {
    const typed = get("iv-link-question").value === "typed";
    get("iv-link-manual").hidden = !typed;
    const text = selectedWording();
    const link = text && questionLink(d, text, book);
    if (chooseCategory)
      get("iv-link-category").value = link?.valid ? link.category : "";
    get("iv-link-count").textContent = text
      ? "This wording matches " +
        reach(detectedByKey.get(questionKey(text))) +
        "."
      : "";
    const save = get("modalform").querySelector('button[type="submit"]');
    save.disabled = !questionKey(text) || !get("iv-link-category").value;
  }

  function draw() {
    const detected = interviewQuestions(d);
    detectedByKey = new Map(detected.map((q) => [questionKey(q.question), q]));
    const links = d.coding.questionLinks || [];
    const seen = new Set(detectedByKey.keys());
    choices = detected.map((q) => q.question);
    for (const link of links) {
      const key = questionKey(link.question);
      if (!seen.has(key)) {
        choices.push(link.question);
        seen.add(key);
      }
    }
    get("iv-link-editor").innerHTML =
      formselect(
        "iv-link-question",
        "Interview question",
        [
          ["", "Choose a question"],
          ...choices.map((q, index) => [String(index), q]),
          ["typed", "Type another wording…"],
        ],
        "",
      ) +
      '<label id="iv-link-manual" hidden>Question wording<textarea id="iv-link-wording" rows="2" maxlength="1200" aria-describedby="iv-link-wording-hint"></textarea><small id="iv-link-wording-hint">Enter the words the interviewer used, leaving out their name.</small></label>' +
      '<small id="iv-link-count" role="status"></small>' +
      formselect(
        "iv-link-category",
        "Codebook category",
        [["", "Choose a category"], ...paths],
        "",
      ) +
      (!detected.length
        ? "<small>To find questions in a transcript, use <strong>Choose passages for coding</strong> to identify the interviewer. You can also enter wording for a later interview.</small>"
        : "");
    get("iv-link-list").innerHTML = links.length
      ? links
          .map((l, i) => {
            const branch = questionLink(d, l.question, book);
            return `<div class="iv-question-link"><span><strong>${esc(l.question)}</strong><br>${esc(l.category)}${branch?.valid ? "" : " · Choose a current category"}<br><small>${esc(reach(detectedByKey.get(questionKey(l.question))))}</small></span><div class="action-row"><button type="button" data-edit-link="${i}">Edit link</button><button type="button" class="plain" data-remove-link="${i}">Remove link</button></div></div>`;
          })
          .join("")
      : "<p>No questions linked yet.</p>";
    get("iv-link-question").onchange = () => {
      updateSelection(true);
      get("iv-link-status").textContent = "";
      if (get("iv-link-question").value === "typed")
        get("iv-link-wording").focus();
    };
    get("iv-link-wording").oninput = () => updateSelection(false);
    get("iv-link-category").onchange = () => updateSelection(false);
    get("iv-link-list").onclick = (event) => {
      if (!current()) return;
      const edit = event.target.closest("[data-edit-link]");
      const remove = event.target.closest("[data-remove-link]");
      if (edit) {
        const k = questionKey(links[Number(edit.dataset.editLink)].question);
        get("iv-link-question").value = String(
          choices.findIndex((q) => questionKey(q) === k),
        );
        updateSelection(true);
        get("iv-link-category").focus();
      }
      if (remove) {
        const [removed] = links.splice(Number(remove.dataset.removeLink), 1);
        api.recordWork("Removed a question-to-category link", [
          removed.category,
        ]);
        refresh();
        draw();
        get("iv-link-status").textContent = "Link removed.";
        get("iv-link-question").focus();
      }
    };
    updateSelection(true);
  }
  draw();
  get("iv-link-question").focus();
}
