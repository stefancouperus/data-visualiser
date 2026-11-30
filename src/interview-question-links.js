import { approvedBook, labelKey } from "./coding.js";
import {
  interviewPassageScope,
  questionWithoutSpeaker,
  speakerTag,
  standardInterviewer,
} from "./coding-passages.js";

// Ignore presentation differences only. Negations, names, word order and
// internal punctuation can change which codebook category a question refers to.
export function questionKey(wording) {
  return typeof wording === "string"
    ? wording
        .normalize("NFC")
        .trim()
        .replace(/[?？]+$/u, "")
        .trim()
        .replace(/\s+/gu, " ")
        .toLowerCase()
    : "";
}

function plainWording(d, raw) {
  const tag = speakerTag(raw);
  if (
    tag &&
    (standardInterviewer(tag) ||
      d.passages?.some((p) => p.interviewerTag === tag))
  )
    return questionWithoutSpeaker(raw);
  return raw.trim();
}

const canonicalPath = (path) =>
  path
    .split("›")
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" › ");
const pathKey = (path) => labelKey(canonicalPath(path));

// Include intermediate branches. Some codebooks also define the parent
// itself as an assignable label, in addition to its children.
export function codebookBranches(vocabulary) {
  const branches = new Map();
  for (const entry of vocabulary) {
    const parts = canonicalPath(entry.category || "")
      .split(" › ")
      .filter(Boolean);
    for (let i = 1; i <= parts.length; i++) {
      const path = parts.slice(0, i).join(" › ");
      if (!branches.has(pathKey(path))) branches.set(pathKey(path), path);
    }
  }
  return [...branches.values()];
}

export function labelsForCategory(vocabulary, category) {
  if (!category) return [];
  const branch = pathKey(category);
  return vocabulary.filter((entry) => {
    const parent = pathKey(entry.category || "");
    const label = pathKey(
      [entry.category, entry.sourceLabel || entry.label]
        .filter(Boolean)
        .join(" › "),
    );
    return (
      parent === branch || parent.startsWith(branch + " › ") || label === branch
    );
  });
}

export function questionLink(
  d,
  precedingQuestion,
  vocabulary = approvedBook(d),
) {
  if (!precedingQuestion || !d.coding?.questionLinks?.length) return null;
  const key = questionKey(plainWording(d, precedingQuestion));
  const matches = d.coding.questionLinks.filter(
    (l) => questionKey(l.question) === key,
  );
  if (!matches.length) return null;
  const { category, inactive } = matches[0];
  const path = codebookBranches(vocabulary).find(
    (c) => pathKey(c) === pathKey(category),
  );
  return {
    category: path || category,
    valid: matches.length === 1 && !inactive && !!path,
  };
}

export function confirmQuestionLink(
  d,
  wording,
  category,
  vocabulary = approvedBook(d),
) {
  const question = plainWording(d, wording);
  const key = questionKey(question);
  if (!key || question.length > 1200)
    throw Error("Enter a question of up to 1,200 characters.");
  const path = codebookBranches(vocabulary).find(
    (c) => pathKey(c) === pathKey(category),
  );
  if (!path) throw Error("Choose a category from your approved codebook.");
  d.coding ||= {};
  const links = (d.coding.questionLinks ||= []);
  const previous = links.find((l) => questionKey(l.question) === key);
  if (previous) {
    previous.category = path;
    delete previous.inactive;
  } else links.push({ question, category: path });
}

// A removed branch must not silently reactivate if a new codebook or a newly
// added label later reuses that path. The student can explicitly confirm it again.
export function reconcileQuestionLinks(d, renamedFrom = "", renamedTo = "") {
  if (!d.coding?.questionLinks?.length) return;
  const branches = new Set(codebookBranches(approvedBook(d)).map(pathKey));
  for (const link of d.coding.questionLinks) {
    if (link.inactive) continue;
    if (renamedFrom && pathKey(link.category) === pathKey(renamedFrom)) {
      if (
        renamedTo &&
        (pathKey(renamedFrom) === pathKey(renamedTo) ||
          !branches.has(pathKey(renamedFrom)))
      ) {
        link.category = renamedTo;
      } else {
        // The editor can rename one level while some nested labels still
        // use the old branch. Let the student choose between the two.
        link.inactive = true;
      }
    }
    if (!branches.has(pathKey(link.category))) link.inactive = true;
  }
}

// A confirmed question can be reused when the next transcriber omits its
// question mark. Speaker, source, adjacency and consent checks still apply.
export function questionsForLinks(d, originals) {
  const keys = new Set(
    (d.coding?.questionLinks || []).map((l) => questionKey(l.question)),
  );
  return interviewPassageScope(originals, (wording) =>
    keys.has(questionKey(wording)),
  );
}

export function interviewQuestions(d) {
  const originals = d.passages.filter((p) => !p.parent);
  const scope = questionsForLinks(d, originals);
  const found = new Map();
  for (const p of originals) {
    const raw = scope.questions.get(p.id);
    if (!raw || !scope.included.has(p.id)) continue;
    const question = questionWithoutSpeaker(raw);
    const key = questionKey(question);
    if (!found.has(key))
      found.set(key, { question, sources: new Set(), answers: new Set() });
    const row = found.get(key);
    row.sources.add(p.source);
    row.answers.add(JSON.stringify([p.source, p.turnId || p.id]));
  }
  return [...found.values()].map(({ question, sources, answers }) => ({
    question,
    interviews: sources.size,
    answers: answers.size,
  }));
}
