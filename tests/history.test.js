import test from "node:test";
import assert from "node:assert/strict";
import { fresh, verifyProject, settingsProject } from "../src/project.js";
import {
  tutorRecord,
  tutorHistoryForRequest,
  readTutorHistory,
  projectPackage,
  previousWork,
} from "../src/tutor-history.js";
import { confirmSurveyFields } from "../src/survey-workspace.js";
import { makeTable } from "../src/import.js";

test("changing the survey shortlist keeps previous answers out of automatic chat history and recall", () => {
  const p = fresh();
  const d = makeTable(
    [
      ["Route", "Written response"],
      ["Bus", "private older answer"],
      ["Bike", "second answer"],
    ],
    "Survey",
  );
  p.active = d.id;
  confirmSurveyFields(p, d, ["c1"]);
  const record = tutorRecord(p);
  record.activity.push("Previous figure included private older answer");
  record.messages.push({ role: "assistant", content: "private older answer" });
  confirmSurveyFields(p, d, ["c0"]);
  record.messages.push({
    role: "user",
    content: "Current question about transport",
  });
  const context = (r, q = "Explain the current figure") =>
    tutorHistoryForRequest(d, r, q);
  assert.doesNotMatch(JSON.stringify(context(record)), /private older answer/);
  assert.match(JSON.stringify(context(record)), /Current question/);
  assert.match(
    JSON.stringify(context(record, "Revisit our earlier project work")),
    /private older answer/,
  );
  p.includeBotChat = true;
  let loaded = readTutorHistory(projectPackage(p).tutorHistory, [d.id])[d.id];
  assert.deepEqual(context(loaded), context(record));
  p.includeBotChat = false;
  loaded = readTutorHistory(projectPackage(p).tutorHistory, [d.id])[d.id];
  loaded.messages.push({
    role: "user",
    content: "New conversation after reopening",
  });
  assert.match(JSON.stringify(context(loaded)), /New conversation/);
  assert.doesNotMatch(JSON.stringify(context(loaded)), /private older answer/);
});
test("per-dataset history can be revisited without leaking other datasets or exporting chat by default", () => {
  const p = fresh();
  p.datasets = ["a", "b"].map((id) => ({
    id,
    kind: "text",
    sources: [],
    passages: [],
  }));
  p.active = "a";
  const record = tutorRecord(p);
  record.activity.push("Created a year comparison.");
  record.messages.push(
    { role: "user", content: "Why group by year?" },
    { role: "assistant", content: "Each year is a comparison group." },
  );
  p.active = "b";
  assert.deepEqual(tutorRecord(p).messages, []);
  p.active = "a";
  assert.equal(projectPackage(p).tutorHistory.a.messages, undefined);
  p.includeBotChat = true;
  const copy = verifyProject(JSON.parse(JSON.stringify(projectPackage(p))));
  assert.deepEqual(tutorRecord(copy), record);
  assert.match(
    previousWork(
      tutorRecord(copy),
      "Why did we group by year?",
    ).earlierExchanges.join(" "),
    /comparison group/,
  );
  assert.equal(settingsProject(p).tutorHistory, undefined);
  const old = projectPackage(p);
  delete old.tutorHistory;
  assert.deepEqual(tutorRecord(verifyProject(old)).activity, []);
});

test("project focus survives a project download without chat and older projects open without a focus", () => {
  const p = fresh();
  p.researchFocus = "Which services reach shift workers?";
  assert.equal(verifyProject(projectPackage(p)).researchFocus, p.researchFocus);
  assert.equal(
    verifyProject(settingsProject(p)).researchFocus,
    p.researchFocus,
  );
  delete p.researchFocus;
  assert.equal(verifyProject(p).researchFocus, "");
});

test("incomplete views and duplicate datasets are rejected before switching projects", () => {
  const p = fresh();
  p.views = [null, {}];
  assert.throws(() => verifyProject(p), /incomplete views/);
  p.views = [];
  const d = { id: "aa", kind: "text", sources: [], passages: [] };
  p.datasets = [d, d];
  assert.throws(() => verifyProject(p), /duplicate datasets/);
  const passage = {
    id: "answer",
    source: "Interview",
    text: "A response",
    codes: [],
  };
  p.datasets = [{ ...d, passages: [passage, { ...passage }] }];
  assert.throws(() => verifyProject(p), /same identifier/);
  const field = { id: "question", label: "Opinion", levels: [] };
  p.datasets = [
    { id: "survey", kind: "table", fields: [field, { ...field }], rows: [] },
  ];
  assert.throws(() => verifyProject(p), /same identifier/);
});
