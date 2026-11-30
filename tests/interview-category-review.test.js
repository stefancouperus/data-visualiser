import test from "node:test";
import assert from "node:assert/strict";
import {
  applyCodingBatch,
  bookEntries,
  checkedSuggestions,
  codingGuide,
} from "../src/coding.js";
import { interviewBatches } from "../src/interviews.js";
import {
  guideForQuestionCategory,
  prepareCategoryReview,
  splitCategorySuggestions,
} from "../src/interview-category-review.js";
import { requestInterviewCoding } from "../src/interview-coding-request.js";

const entries = bookEntries([
  {
    label: "Monthly",
    category: "Organisation › Meetings",
    definition: "Regular meetings",
  },
  {
    label: "Monthly",
    category: "Organisation › Messages",
    definition: "Regular correspondence",
  },
  { label: "Monthly", category: "Travel", definition: "Regular travel" },
  {
    label: "Reminder",
    category: "Organisation › Messages",
    definition: "A notice to act",
  },
]);
const guide = {
  mode: "deductive",
  vocabulary: entries,
  limits: { perPassage: 2 },
};
const answer = { id: "a", source: "One", text: "Eens per maand.", codes: [] };
const link = (category) => ({ category, valid: true });
const proposal = (code) => ({ id: "a", code, quote: "per maand" });
test("a confirmed branch restricts the actual request, normalisation, and missed-label verification", async () => {
  for (const missed of [false, true]) {
    const scoped = guideForQuestionCategory(
      { ...guide, ...(missed ? { reviewPass: "missed" } : {}) },
      link("Organisation › Meetings"),
    );
    const payloads = [];
    const rows = await requestInterviewCoding(
      { guide: scoped, passages: [answer] },
      async (payload) => {
        payloads.push(payload);
        return JSON.stringify(
          payload.skill === "verifyCoding"
            ? { keep: ["v1"] }
            : {
                suggestions: [
                  proposal("Monthly"),
                  proposal("Travel › Monthly"),
                  proposal("Organisation"),
                ],
              },
        );
      },
    );
    assert.deepEqual(
      payloads[0].context.guide.vocabulary.map((e) => e.label),
      ["Meetings › Monthly"],
    );
    assert.match(payloads[0].question, /already established the topic/);
    assert.match(payloads[0].question, /brief answer need not repeat/);
    assert.match(payloads[0].question, /answer itself supports/);
    assert.doesNotMatch(payloads[0].question, /If the subject is missing/);
    assert.equal(payloads[0].context.passages[0].precedingQuestion, undefined);
    assert.deepEqual(
      checkedSuggestions(rows, [answer], scoped).map((r) => r.code),
      ["Meetings › Monthly"],
    );
    assert.ok(!rows.some((r) => r.code === "Travel › Monthly"));
    if (missed) {
      assert.equal(
        payloads[1].context.confirmedCategory,
        scoped.confirmedCategory,
      );
      assert.equal(payloads[1].context.candidates.length, 1);
      assert.match(payloads[1].question, /already established the topic/);
    }
  }
});
test("an unlinked topic is never presented to the model as confirmed", async () => {
  await requestInterviewCoding(
    { guide, passages: [answer] },
    async (payload) => {
      assert.match(payload.question, /Establish the topic from the answer/);
      assert.match(payload.question, /needsCategory:true/);
      assert.doesNotMatch(payload.question, /already established the topic/);
      return '{"suggestions":[]}';
    },
  );
});
test("first-pass short-answer citations can select only words from the proposed participant answer", async () => {
  const scoped = guideForQuestionCategory(guide, link("Travel"));
  const passages = [
    { ...answer, precedingQuestion: "Travelling more often?" },
    { ...answer, id: "b", text: "Once in a while." },
  ];
  const found = await requestInterviewCoding(
    { guide: scoped, passages },
    async ({ context, question }) => {
      assert.match(question, /Omit the quote field/);
      assert.ok(question.length < 4000);
      const [a, b] = context.passages;
      assert.deepEqual(
        a.extracts.map((e) => e.text),
        [a.text],
      );
      const row = {
        id: a.id,
        code: "Travel › Monthly",
        extractId: a.extracts[0].id,
      };
      return JSON.stringify({
        suggestions: [
          { ...row, extractId: b.extracts[0].id },
          { ...row, quote: a.precedingQuestion },
          { ...row, extractId: "unknown", quote: a.text },
          row,
        ],
      });
    },
  );
  assert.equal(found.length, 1);
  assert.equal(found[0].quote, answer.text);
});
test("a miscopied bare sublabel can recover only original words, and keeps any pending category", async () => {
  for (const linked of [true, false]) {
    const scoped = guideForQuestionCategory(
      guide,
      linked && link("Organisation › Meetings"),
    );
    const code = linked ? "Meetings › Monthly" : "Monthly";
    const calls = [];
    const found = await requestInterviewCoding(
      { guide: scoped, passages: [answer] },
      async (payload) => {
        calls.push(payload);
        if (calls.length === 1)
          return JSON.stringify({
            suggestions: [{ ...proposal("Monthly"), quote: "once a month" }],
          });
        assert.deepEqual(payload.context.proposedPairs, [
          {
            id: "a",
            code,
            ...(!linked && { needsCategory: true }),
          },
        ]);
        return JSON.stringify({
          suggestions: [
            {
              id: "a",
              code,
              extractId: payload.context.passages[0].extracts[0].id,
            },
          ],
        });
      },
    );
    assert.equal(calls.length, 2);
    assert.equal(found.length, 1);
    assert.equal(found[0].code, code);
    assert.equal(found[0].quote, answer.text);
    assert.equal(!!found[0].needsCategory, !linked);
  }
});
test("an umbrella link with repeated descendants and a thematic question wait for a human choice", () => {
  for (const [scope, count] of [
    [undefined, 3],
    [link("Organisation"), 2],
  ]) {
    const scoped = guideForQuestionCategory(guide, scope);
    const { assignments, unresolved } = splitCategorySuggestions(
      [proposal("Monthly"), proposal("Meetings › Monthly")],
      [answer],
      scoped,
    );
    assert.equal(assignments.length, 0);
    assert.equal(unresolved.length, 1);
    const draft = {
      matches: [],
      unresolved,
      ...(scope && { categoryLinks: { a: scope } }),
    };
    const row = prepareCategoryReview(draft, guide, [answer]).decisions[0];
    assert.equal(row.options.length, count);
    assert.equal(row.choice, "");
    draft.categoryChoices = { [row.key]: "Messages › Monthly" };
    assert.equal(
      prepareCategoryReview(draft, guide, [answer]).decisions[0].choice,
      "Messages › Monthly",
    );
  }
});
test("interview batches preserve branch boundaries; an invalid link never sends a model request", async () => {
  const p = [...["a", "b", "c", "d"].map((id) => ({ ...answer, id }))];
  const map = {
    a: link("Travel"),
    b: link("Travel"),
    c: link("Organisation"),
    d: { category: "Former", valid: false },
  };
  assert.deepEqual(
    interviewBatches(
      { passages: p },
      ["One"],
      p.map((r) => r.id),
      true,
      false,
      map,
    ).map((batch) => batch.map((r) => r.passageId)),
    [["a", "b"], ["c"], ["d"]],
  );
  assert.deepEqual(
    await requestInterviewCoding(
      { guide: guideForQuestionCategory(guide, map.d), passages: [answer] },
      () => {
        throw Error("Unexpected request");
      },
    ),
    [],
  );
  const reviewed = prepareCategoryReview(
    {
      matches: [proposal("Travel › Monthly")],
      categoryLinks: { a: link("Organisation › Meetings") },
    },
    guide,
    [answer],
  );
  assert.deepEqual(reviewed.ordinary, []);
  assert.deepEqual(reviewed.decisions, []);
});

test("a pending category decision cannot enter an assignment through the general coding writer", () => {
  const unresolved = { ...proposal("Reminder"), needsCategory: true };
  assert.deepEqual(checkedSuggestions([unresolved], [answer], guide), []);
  const duplicate = splitCategorySuggestions(
    [proposal("Travel › Monthly")],
    [{ ...answer, codes: ["Travel › Monthly"] }],
    guide,
  );
  assert.deepEqual(duplicate.unresolved, []);
});

test("an extra manual category choice leaves the review intact and explains the limit", () => {
  const book = ["One", "Two", "Three"].map((label) => ({
    label,
    definition: label,
  }));
  for (const missed of [false, true]) {
    const data = {
      passages: [{ ...answer, codes: [] }],
      coding: { mode: "deductive", book },
    };
    const active = codingGuide(data);
    if (missed) active.reviewPass = "missed";
    assert.throws(
      () =>
        applyCodingBatch(
          data,
          book.map((e) => proposal(e.label)),
          active,
        ),
      /leave a category choice uncoded/,
    );
    assert.deepEqual(data.passages[0].codes, []);
  }
});
