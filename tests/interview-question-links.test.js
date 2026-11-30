import test from "node:test";
import assert from "node:assert/strict";
import { corpus, texts } from "../src/import.js";
import { bookEntries } from "../src/coding.js";
import { establish } from "../src/interviews.js";
import { newView } from "../src/analysis.js";
import {
  fresh,
  verifyProject,
  editInterviewCategory,
  editInterviewLabel,
} from "../src/project.js";
import {
  codebookBranches,
  confirmQuestionLink,
  interviewQuestions,
  labelsForCategory,
  questionLink,
  questionKey,
  questionsForLinks,
} from "../src/interview-question-links.js";

const book = (rows) =>
  bookEntries(rows.map((row) => ({ definition: "", ...row })));

function fixture() {
  const d = corpus(
    "Transport interviews",
    [
      ...texts("One", [
        "[00:01] KL: Hoe vaak leest u nieuwsbrieven?",
        "AB: Elk jaar.",
        "KL: Vergadert u ook?",
        "AB: Ja.",
      ]),
      ...texts("Two", [
        "Interviewer: Hoe vaak leest u nieuwsbrieven?",
        "P: Bijna nooit.",
      ]),
    ],
    ["One", "Two"],
  );
  for (const p of d.passages)
    if (p.text.includes("KL:")) p.interviewerTag = "KL";
  establish(
    d,
    book([
      { label: "Annual", category: "Newsletters" },
      { label: "Annual", category: "Meetings" },
    ]),
  );
  d.coding.categories = ["Newsletters", "Meetings"];
  const project = {
    ...fresh(),
    datasets: [d],
    active: d.id,
    views: [newView(d), newView(d)],
  };
  return { project, d };
}

test("a confirmed question matches across transcribers and interviews without matching another wording by accident", () => {
  const { d, project } = fixture();
  const questions = interviewQuestions(d);
  assert.deepEqual(questions, [
    { question: "Hoe vaak leest u nieuwsbrieven?", interviews: 2, answers: 2 },
    { question: "Vergadert u ook?", interviews: 1, answers: 1 },
  ]);
  confirmQuestionLink(d, questions[0].question, "Newsletters");
  for (const wording of [
    "[00:39] KL: HOE VAAK leest u nieuwsbrieven?",
    "Q: Hoe vaak leest u nieuwsbrieven？",
    "Hoe vaak  leest u nieuwsbrieven",
  ]) {
    assert.deepEqual(questionLink(d, wording), {
      category: "Newsletters",
      valid: true,
    });
  }
  for (const wording of [
    "Hoe vaak schrijft u nieuwsbrieven?",
    "Vergadert u ook?",
    "P: Hoe vaak leest u nieuwsbrieven?",
    "",
  ]) {
    assert.equal(questionLink(d, wording), null);
  }
  confirmQuestionLink(d, "Krijgt u een nieuwsbrief?", "Newsletters");
  assert.equal(d.coding.questionLinks.length, 2);
  confirmQuestionLink(d, "Hoe vaak leest u nieuwsbrieven?", "Meetings");
  assert.equal(d.coding.questionLinks.length, 2);
  const restored = verifyProject(JSON.parse(JSON.stringify(project)))
    .datasets[0];
  assert.deepEqual(
    questionLink(restored, "Interviewer: Hoe vaak leest u nieuwsbrieven?"),
    { category: "Meetings", valid: true },
  );
  assert.equal(
    questionLink(restored, "Krijgt u een nieuwsbrief?").category,
    "Newsletters",
  );
  assert.notEqual(
    questionKey("New or ongoing?"),
    questionKey("New and ongoing?"),
  );
});

test("saved review data preserves unresolved choices and rejects references to a different project or batch", () => {
  const { project, d } = fixture();
  const id = d.passages[1].id;
  const row = { id, code: "Annual", quote: "Elk jaar.", needsCategory: true };
  const link = { category: "Meetings", valid: true };
  const key = JSON.stringify([id, "annual", row.quote]);
  const draft = {
    source: "One",
    ids: [id],
    matches: [],
    total: 1,
    next: 0,
    reviewPass: "missed",
    originalOnly: true,
    unresolved: [row],
    categoryLinks: { [id]: link },
    categoryChoices: { [key]: "" },
    verifying: {
      suggestions: [],
      excluded: {},
      unresolved: [{ ...row, id: "p1" }],
    },
  };
  const verify = (changes) => {
    d.interviews.draft = { ...draft, ...changes };
    return verifyProject(structuredClone(project)).datasets[0].interviews.draft;
  };
  assert.deepEqual(verify({}), draft);
  for (const changes of [
    { categoryLinks: { unknown: link } },
    { categoryLinks: { [id]: { category: "Meetings", valid: "yes" } } },
    { categoryChoices: { "[": "Annual" } },
    { unresolved: [{ ...row, quote: "" }] },
    { verifying: { ...draft.verifying, unresolved: [{ ...row, id: "p7" }] } },
  ])
    assert.throws(() => verify(changes), /review progress/);
});

test("a category offers only its subtree, including its explicitly codable parent", () => {
  const entries = book([
    { category: "Contact", label: "Meetings" },
    { category: "Contact › Meetings › Online", label: "Annual" },
    { category: "Contact › Events", label: "Annual" },
    { category: "Contacted people", label: "Annual" },
    { label: "Unrelated" },
  ]);
  assert.deepEqual(codebookBranches(entries), [
    "Contact",
    "Contact › Meetings",
    "Contact › Meetings › Online",
    "Contact › Events",
    "Contacted people",
  ]);
  assert.deepEqual(
    labelsForCategory(entries, "Contact › Meetings"),
    entries.slice(0, 2),
  );
  assert.deepEqual(labelsForCategory(entries, "Contact"), entries.slice(0, 3));
  assert.deepEqual(
    labelsForCategory(entries, "contact › meetings › online"),
    entries.slice(1, 2),
  );
  assert.deepEqual(labelsForCategory(entries, ""), []);
});

test("category renames preserve a link, removed branches require reconfirmation even if their spelling returns", () => {
  const { d, project } = fixture();
  const q = "How often do you communicate?";
  confirmQuestionLink(d, q, "Newsletters");
  editInterviewCategory(project, d, "Newsletters", "Bulletins");
  assert.deepEqual(questionLink(d, q), { category: "Bulletins", valid: true });
  editInterviewCategory(project, d, "Bulletins", "");
  assert.deepEqual(questionLink(d, q), { category: "Bulletins", valid: false });
  establish(d, book([{ category: "Bulletins", label: "Daily" }]));
  assert.deepEqual(questionLink(d, q), { category: "Bulletins", valid: false });
  confirmQuestionLink(d, q, "Bulletins");
  assert.equal(questionLink(d, q).valid, true);
  editInterviewLabel(project, d, { oldLabel: "Daily", remove: true });
  assert.equal(questionLink(d, q).valid, false);
  assert.throws(
    () => confirmQuestionLink(d, q, "Unknown"),
    /approved codebook/,
  );
});

test("a removed branch from a replacement uploaded book cannot authorise new labels", () => {
  const { d } = fixture();
  const q = "How often do you meet?";
  confirmQuestionLink(d, q, "Meetings");
  establish(d, book([{ category: "Travel", label: "Annual" }]));
  assert.equal(questionLink(d, q).valid, false);
  establish(d, book([{ category: "Meetings", label: "Monthly" }]));
  assert.equal(questionLink(d, q).valid, false);
});

test("an identified interviewer can reuse a confirmed wording transcribed without a question mark", () => {
  const { d } = fixture();
  const later = texts("Three", [
    "Interviewer: Hoe vaak leest u nieuwsbrieven",
    "P: Nooit.",
    "P: Hoe vaak leest u nieuwsbrieven?",
    "P: Dat is lastig.",
    "Interviewer: Iets ongerelateerd",
    "P: Ja.",
    "Interviewer: Mag ik het interview opnemen?",
    "P: Nee.",
  ]);
  d.sources.push("Three");
  d.passages.push(...later);
  assert.equal(interviewQuestions(d)[0].answers, 2);
  confirmQuestionLink(d, "Hoe vaak leest u nieuwsbrieven?", "Newsletters");
  confirmQuestionLink(d, "Mag ik het interview opnemen?", "Newsletters");
  assert.equal(interviewQuestions(d)[0].answers, 3);
  assert.deepEqual(
    [...questionsForLinks(d, later).questions.keys()],
    [later[1].id],
  );
});

test("pending coding keeps its question branches and batch boundaries during codebook edits", () => {
  const { d, project } = fixture();
  const id = d.passages[1].id;
  const draft = {
    ids: [id],
    next: 1,
    total: 2,
    matches: [],
    categoryLinks: { [id]: { category: "Newsletters", valid: true } },
  };
  d.interviews.draft = draft;
  const annual = d.coding.book.find((e) => e.category === "Newsletters").label;
  for (const change of [
    () => editInterviewCategory(project, d, "Newsletters", "Other"),
    () => editInterviewCategory(project, d, "Newsletters", ""),
    () => editInterviewLabel(project, d, { oldLabel: annual, remove: true }),
    () =>
      editInterviewLabel(project, d, {
        oldLabel: annual,
        definition: "Every month",
      }),
    () =>
      editInterviewLabel(project, d, {
        label: "Quarterly",
        category: "Newsletters",
      }),
  ]) {
    assert.throws(change, /current coding draft/);
    assert.equal(d.interviews.draft, draft);
  }
  // An older interrupted draft may refer to a branch that is already gone.
  draft.categoryLinks[id].category = "Obsolete branch";
  assert.throws(
    () =>
      editInterviewLabel(project, d, {
        label: "New code",
        category: "Obsolete branch",
      }),
    /current coding draft/,
  );
  assert.equal(d.interviews.draft.next, 1);
  assert.equal(d.interviews.draft.total, 2);
});

test("an unlinked category choice survives cosmetic and unrelated edits until the review finishes", () => {
  const { d, project } = fixture();
  const id = d.passages[1].id;
  const chosen = d.coding.book.find((e) => e.category === "Meetings").label;
  const row = { id, code: "Annual", quote: "Elk jaar.", needsCategory: true };
  const key = JSON.stringify([id, "annual", row.quote]);
  d.interviews.draft = {
    ids: [id],
    next: 1,
    total: 1,
    matches: [],
    unresolved: [row],
    categoryChoices: { [key]: chosen },
  };
  editInterviewLabel(project, d, { oldLabel: chosen, colour: "#ab1234" });
  editInterviewLabel(project, d, { label: "Fare", category: "Costs" });
  editInterviewCategory(project, d, "Costs", "Prices");
  assert.deepEqual(d.interviews.draft.categoryChoices, { [key]: chosen });
  assert.deepEqual(d.interviews.draft.unresolved, [row]);
  assert.throws(
    () => editInterviewLabel(project, d, { oldLabel: chosen, remove: true }),
    /current coding draft/,
  );
  assert.throws(
    () =>
      editInterviewLabel(project, d, { label: "Annual", category: "Prices" }),
    /current coding draft/,
  );
  delete d.interviews.draft;
  assert.doesNotThrow(() =>
    editInterviewLabel(project, d, { oldLabel: chosen, remove: true }),
  );
});
