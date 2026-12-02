import assert from "node:assert/strict";
import test from "node:test";
import {
  applyCodingBatch,
  codingGuide,
  rememberDeclinedLabels,
} from "../src/coding.js";
import { interviewBatches, reviewedMatches } from "../src/interviews.js";
import { requestInterviewCoding } from "../src/interview-coding-request.js";
import { verifyMissedSuggestions } from "../src/verify-missed-labels.js";

function example() {
  const book = [
    "Time",
    "Costs",
    "Invitation",
    "Childcare",
    "Support",
    "Travel",
  ].map((label) => ({ label, definition: "Meaning of " + label }));
  const original = {
    id: "a",
    source: "Student",
    text: "Childcare costs time; my neighbour invited me.",
    codes: ["Time"],
  };
  const excerpt = {
    id: "quote",
    source: "Student",
    parent: "a",
    start: 10,
    text: "costs",
    codes: ["Costs"],
  };
  const empty = {
    id: "neutral",
    source: "Student",
    text: "My bag is green.",
    codes: [],
  };
  const other = {
    id: "other",
    source: "Neighbour",
    text: "I paid.",
    codes: [],
  };
  const d = { coding: { book }, passages: [original, excerpt, empty, other] };
  const guide = { ...codingGuide(d, "deductive"), reviewPass: "missed" };
  return { d, book, original, excerpt, guide };
}

test("a second look checks original and excerpt labels, protects prior decisions and limits only additions", () => {
  const { d, book, original, excerpt, guide } = example();
  rememberDeclinedLabels(original, [book[4]]);
  const [batch] = interviewBatches(
    d,
    ["Student"],
    ["a", "neutral"],
    true,
    true,
  );
  assert.deepEqual(
    batch.map((p) => p.passageId),
    ["a", "neutral"],
  );
  assert.deepEqual(batch[0].codes, ["Time", "Costs"]);
  assert.deepEqual(batch[0].declinedCodes, ["Support"]);
  const raw = [
    ["Time", "time"],
    ["Costs", "costs"],
    ["Support", "neighbour"],
    ["Made up", "Childcare"],
    ["Travel", "bicycle"],
    ["Invitation", "my neighbour invited me"],
    ["Childcare", "Childcare"],
    ["Travel", "time"],
  ].map(([code, quote]) => ({ id: batch[0].id, code, quote }));
  const skipped = {};
  const matches = reviewedMatches(raw, batch, guide, skipped);
  assert.deepEqual(
    matches.map((m) => m.code),
    ["Invitation", "Childcare"],
  );
  assert.deepEqual(skipped, {
    duplicate: 2,
    declined: 1,
    label: 1,
    quote: 1,
    capacity: 1,
  });
  applyCodingBatch(d, matches, guide);
  assert.deepEqual(original.codes, ["Time", "Invitation", "Childcare"]);
  assert.deepEqual(excerpt.codes, ["Costs"]);
  assert.deepEqual(
    original.codingEvidence.map((e) => e.quote),
    ["my neighbour invited me", "Childcare"],
  );
  assert.deepEqual(d.passages[2].codes, []);
  assert.throws(() => applyCodingBatch(d, matches, guide), /no longer match/);
  book[4].definition = "Revised definition";
  const repeat = interviewBatches(d, ["Student"], ["a"], true, true)[0];
  assert.equal(repeat[0].declinedCodes, undefined);
  assert.deepEqual(
    reviewedMatches(raw, repeat, guide).filter((m) =>
      ["Invitation", "Childcare"].includes(m.code),
    ),
    [],
  );
});

test("the missed-label request accepts an empty result without asking again or assigning a label", async () => {
  const { d, guide } = example();
  const [passages] = interviewBatches(d, ["Student"], ["neutral"], true, true);
  let calls = 0;
  const found = await requestInterviewCoding(
    { guide, passages },
    async ({ question, context }) => {
      calls++;
      assert.equal(context.guide.reviewPass, "missed");
      assert.match(question, /no expected number/);
      return JSON.stringify({ suggestions: [] });
    },
  );
  assert.deepEqual(found, []);
  assert.equal(calls, 1);
  assert.deepEqual(d.passages[2].codes, []);
});

test("verification sees shared sublabels and siblings once, excludes unrelated sections and can only retain candidates", async () => {
  const reading = {
    label: "Reading › Rarely",
    sourceLabel: "Rarely",
    category: "Reading",
    definition: "Infrequent reading",
  };
  const writing = {
    label: "Writing › Rarely",
    sourceLabel: "Rarely",
    category: "Writing",
    definition: "Infrequent writing",
  };
  const unrelated = { label: "Bird", definition: "A bird" };
  const regular = {
    label: "Regularly",
    category: "Reading",
    definition: "Reading as a routine",
  };
  const third = {
    label: "Study › Rarely",
    category: "Study",
    sourceLabel: "Rarely",
    definition: "Infrequent study",
  };
  const guide = {
    mode: "deductive",
    reviewPass: "missed",
    vocabulary: [reading, writing, regular, unrelated, third],
    focus: "Private focus",
  };
  const passages = [
    {
      id: "p1",
      source: "Private name",
      text: "I rarely read or write.",
      precedingQuestion: "Do you read and write?",
      codes: [],
    },
    { id: "p2", text: "Unrelated answer", codes: [] },
  ];
  const valid = [reading, writing].map((entry) => ({
    id: "p1",
    code: entry.label,
    quote: passages[0].text,
    reason: "Discovery rationale",
  }));
  const raw = [
    ...valid,
    { id: "p2", code: "Bird", quote: "invented" },
    { id: "p1", code: "New Label", quote: "rarely" },
  ];
  let saved;
  const found = await verifyMissedSuggestions(
    { guide, passages },
    raw,
    async ({ skill, context }) => {
      assert.equal(skill, "verifyCoding");
      assert.deepEqual(context.passages, [
        {
          id: "p1",
          text: passages[0].text,
          precedingQuestion: passages[0].precedingQuestion,
        },
      ]);
      assert.deepEqual(
        context.candidates.map((c) => [c.id, c.code, c.sublabel]),
        [
          ["v1", reading.label, "Rarely"],
          ["v2", writing.label, "Rarely"],
        ],
      );
      assert.deepEqual(context.comparisonLabels, [
        {
          code: third.label,
          category: third.category,
          definition: third.definition,
          sublabel: third.sourceLabel,
        },
        {
          code: regular.label,
          category: regular.category,
          definition: regular.definition,
        },
      ]);
      assert.doesNotMatch(
        JSON.stringify(context),
        /Private|Discovery rationale|Unrelated answer|Bird/,
      );
      assert.deepEqual(saved.excluded, { quote: 1, label: 1 });
      return '{"keep":["v2"]}';
    },
    (suggestions, excluded) => {
      saved = { suggestions, excluded };
    },
  );
  assert.deepEqual(found, [{ ...valid[1], definition: writing.definition }]);
  assert.deepEqual(passages[0].codes, []);
});

test("a plausible sibling cannot be substituted even when an exact quote is present", async () => {
  const guide = {
    mode: "deductive",
    reviewPass: "missed",
    confirmedCategory: "Decision-making",
    vocabulary: [
      {
        label: "Participant chose",
        category: "Decision-making",
        definition: "The participant made the decision.",
      },
      {
        label: "Another person chose",
        category: "Decision-making",
        definition: "Another person made the decision.",
      },
    ],
  };
  const text = "I suggested an option but my partner made the final choice.";
  const passage = { id: "p1", text, codes: [] };
  const raw = [
    { id: "p1", code: "Participant chose", quote: "I suggested an option" },
  ];
  let saved,
    calls = 0;
  const rows = await verifyMissedSuggestions(
    { guide, passages: [passage] },
    raw,
    async ({ context, question }) => {
      calls++;
      assert.equal(context.passages[0].text, text);
      assert.equal(context.comparisonLabels[0].code, "Another person chose");
      assert.ok(question.includes("Never assign an alternative"));
      assert.equal(saved[0].code, raw[0].code);
      return '{"keep":[]}';
    },
    (pending) => {
      saved = pending;
    },
  );
  assert.equal(calls, 1);
  assert.deepEqual(rows, []);
  assert.deepEqual(passage.codes, []);
});

test("large books bound shared comparison context and never shorten exclusion rules", async () => {
  const focus = {
    label: "Focal meaning",
    category: "Section",
    definition: "Supported meaning",
  };
  const oversized = {
    label: "Very long",
    category: "Section",
    definition: "condition ".repeat(1200) + "unless excluded",
  };
  const siblings = Array.from({ length: 180 }, (_, i) => ({
    label: "Sibling " + i,
    category: "Section",
    definition: "Example qualification ".repeat(30) + "except when " + i,
  }));
  const vocabulary = [focus, oversized, ...siblings];
  const passages = ["p1", "p2"].map((id) => ({
    id,
    text: "Participant words",
    codes: [],
  }));
  const rows = passages.map((p) => ({
    id: p.id,
    code: focus.label,
    quote: p.text,
  }));
  await verifyMissedSuggestions(
    {
      guide: { mode: "deductive", reviewPass: "missed", vocabulary },
      passages,
    },
    rows,
    async ({ context }) => {
      assert.equal(context.candidates.length, 2);
      const compared = context.comparisonLabels;
      assert.ok(compared.length > 0 && compared.length <= 24);
      assert.ok(JSON.stringify(compared).length <= 10001);
      assert.deepEqual(
        new Set(compared.map((entry) => entry.code)).size,
        compared.length,
      );
      assert.ok(
        compared.every((entry) =>
          siblings.some(
            (original) =>
              original.label === entry.code &&
              original.definition === entry.definition,
          ),
        ),
      );
      return '{"keep":[]}';
    },
  );
});

test("an unreadable or invented verification verdict retries and never silently drops pending candidates", async () => {
  const { d, guide } = example();
  const [passages] = interviewBatches(d, ["Student"], ["a"], true, true);
  const candidate = {
    id: "p1",
    code: "Invitation",
    quote: "my neighbour invited me",
  };
  const context = { guide, passages };
  const outputs = [
    '{"keep":["v9"]}',
    '{"keep":["v1"],"correction":"new quote"}',
  ];
  let pending;
  await assert.rejects(
    requestInterviewCoding(
      context,
      async ({ skill }) => {
        if (skill === "coding")
          return JSON.stringify({ suggestions: [candidate] });
        return outputs.shift();
      },
      {
        checkpoint: (suggestions) => {
          pending = suggestions;
        },
      },
    ),
    /could not verify/,
  );
  assert.deepEqual(outputs, []);
  let requests = 0;
  assert.deepEqual(
    await requestInterviewCoding(
      context,
      async ({ skill }) => {
        assert.equal(skill, "verifyCoding");
        requests++;
        return '{"keep":[]}';
      },
      { pending },
    ),
    [],
  );
  assert.equal(requests, 1);
  await assert.rejects(
    verifyMissedSuggestions(context, pending, async () => {
      throw Error("Temporarily unavailable");
    }),
    /Temporarily unavailable/,
  );
});

test("a verifier's description cannot create a coding decision or refer to a different candidate", async () => {
  const { d, guide } = example();
  const [passages] = interviewBatches(d, ["Student"], ["a"], true, true);
  const candidate = {
    id: passages[0].id,
    code: "Invitation",
    quote: "my neighbour invited me",
  };
  const context = {
    guide: { ...guide, confirmedCategory: "Getting help" },
    passages,
  };
  const outputs = [
    { evidence: { v9: "A neighbour helped." }, keep: ["v1"] },
    { evidence: { v1: "A neighbour helped." }, keep: [] },
  ];
  const result = await verifyMissedSuggestions(
    context,
    [candidate],
    async (payload) => {
      assert.equal(payload.context.assessQuote, true);
      return JSON.stringify(outputs.shift());
    },
  );
  assert.deepEqual(result, []);
  assert.deepEqual(outputs, []);
});

test("a second reading of a linked multi-part answer hides prior coding during discovery and restores it before verification", async () => {
  const { guide } = example();
  guide.confirmedCategory = "Journey";
  guide.vocabulary = guide.vocabulary.map((entry) => ({
    ...entry,
    category: "Journey",
  }));
  const passage = {
    id: "p1",
    text: "The journey took an hour. Travel cost money and childcare was difficult.",
    codes: ["Time", "Legacy annotation"],
    declinedCodes: ["Support"],
  };
  const context = { guide, passages: [passage] };
  const original = structuredClone(context);
  let requests = 0,
    pending;
  const found = await requestInterviewCoding(
    context,
    async (payload) => {
      requests++;
      if (payload.skill === "coding") {
        assert.equal(payload.context.guide.reviewPass, undefined);
        assert.equal(
          payload.context.guide.confirmedCategory,
          guide.confirmedCategory,
        );
        assert.deepEqual(payload.context.passages[0].codes, []);
        assert.equal(payload.context.passages[0].declinedCodes, undefined);
        assert.doesNotMatch(payload.question, /second reading for missed/);
        assert.ok(payload.context.passages[0].extracts.length > 1);
        // Include settled and unknown labels as well as two eligible additions.
        // The originals must be considered before applying the per-passage limit.
        const suggestions = [
          "Time",
          "Support",
          "Invented",
          "Costs",
          "Childcare",
        ].map((code) => ({
          id: passage.id,
          code,
          quote: passage.text,
        }));
        return JSON.stringify({ suggestions });
      }
      assert.equal(payload.skill, "verifyCoding");
      assert.deepEqual(pending.excluded, {
        duplicate: 1,
        declined: 1,
        label: 1,
      });
      assert.deepEqual(
        payload.context.candidates.map((c) => c.code),
        ["Costs", "Childcare"],
      );
      assert.deepEqual(
        pending.rows.map((r) => r.code),
        ["Costs", "Childcare"],
      );
      return '{"keep":["v1","v2"]}';
    },
    {
      checkpoint: (rows, excluded) => {
        pending = { rows, excluded };
      },
    },
  );
  assert.equal(requests, 2);
  assert.deepEqual(
    found.map((r) => r.code),
    ["Costs", "Childcare"],
  );
  assert.deepEqual(context, original);
  let repeatCalls = 0;
  const resumed = await requestInterviewCoding(
    context,
    async ({ skill }) => {
      assert.equal(skill, "verifyCoding");
      repeatCalls++;
      return '{"keep":[]}';
    },
    { pending: pending.rows },
  );
  assert.deepEqual(resumed, []);
  assert.equal(repeatCalls, 1);
});

test("blind review accepts no match in one read; heterogeneous or unlinked batches keep the usual missed-label pass", async () => {
  const { guide } = example();
  const p = {
    id: "p1",
    text: "It took a minute. I have nothing else to add.",
    codes: ["Time"],
  };
  for (const [confirmedCategory, passages, independent] of [
    ["Journey", [p], true],
    ["Journey", [p, { ...p, id: "p2" }], true],
    ["Journey", [p, { ...p, id: "p2", codes: [] }], false],
    ["Journey", [{ id: "p1", text: p.text }], false],
    ["Journey", [{ ...p, text: "It took a minute." }], false],
    ["Journey", [{ ...p, codes: ["Costs", "Time"] }], false],
    [undefined, [p], false],
  ]) {
    let calls = 0;
    const found = await requestInterviewCoding(
      { guide: { ...guide, confirmedCategory }, passages },
      async ({ skill, context }) => {
        calls++;
        assert.equal(skill, "coding");
        assert.equal(
          context.guide.reviewPass,
          independent ? undefined : "missed",
        );
        assert.deepEqual(
          context.passages[0].codes,
          independent ? [] : passages[0].codes || [],
        );
        return '{"suggestions":[]}';
      },
    );
    assert.deepEqual(found, []);
    assert.equal(calls, 1);
  }
});
