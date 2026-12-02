import test from "node:test";
import assert from "node:assert/strict";
import { reviewedMatches } from "../src/interviews.js";
import { checkedSuggestions } from "../src/coding.js";
import { requestInterviewCoding } from "../src/interview-coding-request.js";
import { codingFormat } from "../worker/coding-format.js";

const guide = {
  mode: "deductive",
  vocabulary: [{ label: "Delay", definition: "An unplanned wait." }],
  limits: { newPerBatch: 0, perPassage: 3 },
};
const passages = [
  {
    id: "p1",
    passageId: "saved-north",
    source: "North",
    text: "It was late. A delayed bus.",
    codes: [],
  },
  {
    id: "p2",
    passageId: "saved-south",
    source: "South",
    text: "It was late. I cycled.",
    codes: [],
  },
];
const payload = (suggestions) => JSON.stringify({ suggestions });

test("a legacy field spelling restores only the proposed passage, including a quotation shared between interviews", async () => {
  const answer = payload([
    { passageId: "p2", code: "Delay", quote: "It was late." },
    { id: "p2", passageId: "p1", code: "Delay", quote: "It was late." },
    { passageId: "unselected", code: "Delay", quote: "It was late." },
    { id: "p1", code: "Delay", quote: "I cycled." },
    { id: "p1", code: "Bicycle", quote: "It was late." },
  ]);
  let calls = 0;
  const rows = await requestInterviewCoding({ guide, passages }, async () => {
    calls++;
    return answer;
  });
  assert.equal(calls, 1);
  const omitted = {};
  assert.deepEqual(
    reviewedMatches(rows, passages, guide, omitted).map((m) => [
      m.id,
      m.code,
      m.quote,
    ]),
    [["saved-south", "Delay", "It was late."]],
  );
  assert.deepEqual(omitted, { passage: 2, quote: 1, label: 1 });
  assert.deepEqual(
    checkedSuggestions(JSON.parse(answer).suggestions, passages, guide).map(
      (m) => m.id,
    ),
    ["p2"],
  );
});

test("unusable references trigger a bounded correction; a genuine empty response never forces a match", async () => {
  let calls = 0;
  const missing = payload([{ id: "p9", code: "Delay", quote: "It was late." }]);
  await assert.rejects(
    requestInterviewCoding({ guide, passages }, async () => {
      calls++;
      return missing;
    }),
    /could not identify the selected passages/,
  );
  assert.equal(calls, 2);
  calls = 0;
  assert.deepEqual(
    await requestInterviewCoding({ guide, passages }, async () =>
      ++calls === 1 ? missing : payload([]),
    ),
    [],
  );
  assert.equal(calls, 2);
  calls = 0;
  assert.deepEqual(
    await requestInterviewCoding({ guide, passages }, async () => {
      calls++;
      return payload([]);
    }),
    [],
  );
  assert.equal(calls, 1);
});

test("the model can cite only the submitted passages, approved vocabulary and supplied extracts", () => {
  const hierarchical = {
    ...guide,
    vocabulary: [
      { label: "Work › Monthly", sourceLabel: "Monthly" },
      { label: "Travel › Monthly", sourceLabel: "Monthly" },
    ],
  };
  const input = {
    guide: hierarchical,
    passages: [
      { ...passages[0], extracts: [{ id: "P1E1", text: "It was late." }] },
      passages[1],
    ],
  };
  const items =
    codingFormat(input).json_schema.schema.properties.suggestions.items.anyOf;
  assert.equal(items.length, 2);
  const [quoted, cited] = items;
  assert.deepEqual(quoted.properties.id.enum, ["p2"]);
  assert.deepEqual(cited.properties.id.enum, ["p1"]);
  assert.deepEqual(cited.properties.extractId.enum, ["P1E1"]);
  assert.deepEqual(cited.properties.code.enum, [
    "Work › Monthly",
    "Travel › Monthly",
    "Monthly",
  ]);
  assert.equal(cited.properties.needsCategory.type, "boolean");
  const linked = codingFormat({
    ...input,
    guide: { ...hierarchical, vocabulary: hierarchical.vocabulary.slice(0, 1) },
  }).json_schema.schema.properties.suggestions.items.anyOf[1];
  assert.deepEqual(linked.properties.code.enum, ["Work › Monthly"]);
  assert.equal(linked.properties.needsCategory, undefined);
  assert.deepEqual(quoted.required, Object.keys(quoted.properties));
  assert.equal(
    codingFormat({ guide, passages: [passages[0], passages[0]] }),
    undefined,
  );
  const inductive = codingFormat({ guide: { mode: "inductive" }, passages })
    .json_schema.schema.properties.suggestions.items;
  assert.deepEqual(inductive.properties.code, { type: "string" });
  assert.ok(inductive.required.includes("definition"));
});

test("a deductive observation can stand alone and cannot serve as a quote or a label", async () => {
  const context = { guide, passages };
  let calls = 0;
  const found = await requestInterviewCoding(context, async (payload) => {
    calls++;
    const schema = codingFormat(payload.context).json_schema.schema;
    assert.deepEqual(schema.required, ["observations", "suggestions"]);
    assert.deepEqual(
      schema.properties.observations.required,
      passages.map((p) => p.id),
    );
    assert.equal(schema.properties.observations.additionalProperties, false);
    return JSON.stringify({
      observations: Object.fromEntries(
        passages.map((p) => [p.id, "An unsupported interpretation"]),
      ),
      suggestions: [],
    });
  });
  assert.equal(calls, 1);
  assert.deepEqual(found, []);
  for (const alternate of [
    { ...context, readBeforeCoding: true, proposedPairs: [] },
    { ...context, readBeforeCoding: true, guide: { mode: "inductive" } },
    context,
  ])
    assert.deepEqual(codingFormat(alternate).json_schema.schema.required, [
      "suggestions",
    ]);
});

test("short linked answers check each available alternative against that answer or none", () => {
  const linked = {
    ...guide,
    confirmedCategory: "Getting help",
    reviewPass: "missed",
    vocabulary: ["Staff", "Other visitors", "Printed manual", "On my own"].map(
      (label) => ({ label }),
    ),
  };
  const context = {
    guide: linked,
    readBeforeCoding: true,
    passages: passages.map((p, i) => ({
      ...p,
      codes: i ? [] : ["Staff"],
      declinedCodes: i ? [] : ["On my own"],
      extracts: [{ id: "e" + i, text: p.text }],
    })),
  };
  const schema = (c) => codingFormat(c).json_schema.schema;
  const result = schema(context);
  assert.deepEqual(result.required, ["observations", "support", "suggestions"]);
  const checked = result.properties.support.properties;
  assert.deepEqual(checked.p1.required, ["Other visitors", "Printed manual"]);
  assert.deepEqual(
    checked.p2.required,
    linked.vocabulary.map((entry) => entry.label),
  );
  assert.deepEqual(checked.p1.properties["Other visitors"].enum, [
    "none",
    "e0",
  ]);
  assert.deepEqual(checked.p2.properties["Other visitors"].enum, [
    "none",
    "e1",
  ]);
  assert.ok(
    !schema({ ...context, guide: { ...linked, confirmedCategory: "" } })
      .properties.support,
  );
  assert.ok(
    !schema({
      ...context,
      guide: {
        ...linked,
        vocabulary: Array.from({ length: 60 }, (_, i) => ({
          label: "Code " + i,
        })),
      },
    }).properties.support,
  );
});
