import test from "node:test";
import assert from "node:assert/strict";
import { questionAnswerDetails } from "../src/survey-question-details.js";

test("the question preview shows declared answer labels in questionnaire order, including unchosen ones", () => {
  const declared = [
    ["1", "Never"],
    ["2", "Sometimes"],
    ["3", "Always"],
  ];
  const field = {
    type: "category",
    levels: ["Always", "Never"],
    answerLabels: declared,
  };
  assert.deepEqual(questionAnswerDetails(field), {
    heading: "Answer options",
    options: ["Never", "Sometimes", "Always"],
  });
  assert.deepEqual(
    questionAnswerDetails({
      type: "multiple",
      separator: ";",
      levels: ["Bus;Walk", "Walk;Cycle"],
    }).options,
    ["Bus", "Walk", "Cycle"],
  );
  assert.deepEqual(
    questionAnswerDetails({ type: "number", levels: ["5", "2", "1"] }).options,
    ["1", "2", "5"],
  );
});

test("question details describe open answers, numeric entries and dates without listing individual responses", () => {
  for (const field of [
    { type: "text" },
    { type: "category", roles: ["open"] },
    { type: "category", raw: "Q9_4_TEXT" },
    { type: "date" },
    { type: "number" },
  ]) {
    const details = questionAnswerDetails({
      ...field,
      levels: ["Private participant answer"],
    });
    assert.ok(details.note);
    assert.equal(details.options, undefined);
    assert.ok(!JSON.stringify(details).includes("Private"));
  }
});
