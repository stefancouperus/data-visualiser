import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
registerHooks({
  load(url, context, next) {
    if (url.endsWith(".md"))
      return {
        format: "module",
        shortCircuit: true,
        source:
          "export default " +
          JSON.stringify(readFileSync(new URL(url), "utf8")),
      };
    return next(url, context);
  },
});
const worker = (await import("../worker/index.js")).default;
const env = {
  APP_ORIGIN: "https://class.example",
  COURSE_CODE: "test-only",
  SESSION_SECRET: "local-test-signature",
  RUG_API_KEY: "local-test-key",
  CHAT_LIMIT: { limit: async () => ({ success: true }) },
  ACCESS_LIMIT: { limit: async () => ({ success: true }) },
};
const req = (path, data, token) =>
  new Request("https://relay.example" + path, {
    method: "POST",
    headers: {
      Origin: env.APP_ORIGIN,
      Authorization: "Bearer " + (token || ""),
    },
    body: JSON.stringify(data),
  });
test("course unlock is required and transient upstream failure uses Qwen with the same instructions", async (t) => {
  assert.equal(
    (await worker.fetch(req("/session", { code: "incorrect" }), env)).status,
    403,
  );
  assert.equal(
    (await worker.fetch(req("/ask", { question: "hello" }), env)).status,
    401,
  );
  const login = await (
    await worker.fetch(req("/session", { code: "test-only" }), env)
  ).json();
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    const body = JSON.parse(opts.body);
    calls.push(body);
    return calls.length === 1
      ? new Response("", { status: 503 })
      : Response.json({
          choices: [{ message: { content: "Two of four records." } }],
        });
  });
  const result = await (
    await worker.fetch(
      req(
        "/ask",
        {
          question: "Explain this",
          skill: "charts",
          mode: "hints",
          context: { n: 4 },
        },
        login.token,
      ),
      env,
    )
  ).json();
  assert.equal(result.model, "Qwen3.6-35B-A3B-AWQ-4bit");
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].messages, calls[1].messages);
  assert.equal(calls[0].response_format, undefined);
});

test("chart readings constrain each model choice to the calculated options in that panel", async (t) => {
  const { token } = await (
    await worker.fetch(req("/session", { code: env.COURSE_CODE }), env)
  ).json();
  t.mock.method(globalThis, "fetch", async (_, { body }) => {
    const payload = JSON.parse(body);
    const { schema, strict } = payload.response_format.json_schema;
    assert.equal(strict, true);
    assert.deepEqual(schema.properties.action.enum, ["caption"]);
    assert.deepEqual(
      schema.properties.readingChoices.properties.left.enum,
      [0],
    );
    assert.deepEqual(
      schema.properties.readingChoices.properties.right.enum,
      [0, 1],
    );
    assert.deepEqual(schema.properties.readingChoices.required, [
      "left",
      "right",
    ]);
    return Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              action: "caption",
              readingChoices: { left: 0, right: 1 },
            }),
          },
        },
      ],
    });
  });
  const ask = (chartReadings) =>
    worker.fetch(
      req(
        "/ask",
        {
          skill: "recommend",
          question: "Write a caption",
          context: { requestedOutput: "caption", chartReadings },
        },
        token,
      ),
      env,
    );
  const left = { panel: "left", options: ["Two responses."] };
  assert.equal(
    (
      await ask([
        left,
        { panel: "right", options: ["Half agreed.", "One of two."] },
      ])
    ).status,
    200,
  );
  assert.equal((await ask([left, left])).status, 400);
  assert.equal((await ask([null])).status, 400);
});

test("codebook requests pass grouped entries through intact and reject a truncated draft", async (t) => {
  const { token } = await (
    await worker.fetch(req("/session", { code: env.COURSE_CODE }), env)
  ).json();
  const document = "Frequency\n  Listening\n  - Rarely\n  Reading\n  - Rarely";
  const entries = ["Listening", "Reading"].map((branch) => ({
    label: "Rarely",
    category: "Frequency › " + branch,
    definition: "",
  }));
  let context = { document };
  let responseEntries = entries;
  let truncated = false;
  t.mock.method(globalThis, "fetch", async (_url, { body }) => {
    const upstream = JSON.parse(body);
    assert.deepEqual(JSON.parse(upstream.messages[1].content).context, context);
    assert.equal(upstream.temperature, 0);
    const row =
      upstream.response_format.json_schema.schema.properties.entries.items;
    assert.equal(upstream.response_format.json_schema.strict, true);
    assert.deepEqual(
      row.required,
      context.sections
        ? ["label", "category", "definition", "sectionId"]
        : ["label", "category", "definition"],
    );
    if (context.sections)
      assert.deepEqual(
        row.properties.sectionId.enum,
        context.sections.map((s) => s.id),
      );
    assert.match(
      upstream.messages[0].content,
      /identical label in two different categories/,
    );
    return Response.json({
      choices: [
        {
          finish_reason: truncated ? "length" : "stop",
          message: {
            content: JSON.stringify({
              entries: truncated
                ? responseEntries.slice(0, 1)
                : responseEntries,
            }),
          },
        },
      ],
    });
  });
  const ask = () =>
    worker.fetch(
      req(
        "/ask",
        {
          skill: "codebook",
          question: "Extract the labels for review.",
          context,
        },
        token,
      ),
      env,
    );
  const complete = await ask();
  assert.equal(complete.status, 200);
  assert.deepEqual(JSON.parse((await complete.json()).answer).entries, entries);
  context = {
    sections: entries.map((e, i) => ({
      id: "s" + i,
      category: e.category,
      text: e.label,
    })),
  };
  responseEntries = entries.map((e, i) => ({
    ...e,
    sectionId: context.sections[i].id,
  }));
  const sectioned = await ask();
  assert.deepEqual(
    JSON.parse((await sectioned.json()).answer).entries,
    responseEntries,
  );
  truncated = true;
  const partial = await ask();
  assert.equal(partial.status, 422);
  assert.equal((await partial.json()).answer, undefined);
});

test("evidence checks use a strict subset of candidate IDs, preserve an empty verdict and reject truncation", async (t) => {
  const { token } = await (
    await worker.fetch(req("/session", { code: env.COURSE_CODE }), env)
  ).json();
  const context = {
    passages: [{ id: "p1", text: "I write little." }],
    candidates: [
      {
        id: "v1",
        passageId: "p1",
        code: "Writing",
        quote: "write",
        definition: "Writing",
      },
    ],
  };
  let truncated = false;
  t.mock.method(globalThis, "fetch", async (_url, { body }) => {
    const upstream = JSON.parse(body);
    assert.deepEqual(JSON.parse(upstream.messages[1].content).context, context);
    const { schema, strict } = upstream.response_format.json_schema;
    assert.equal(strict, true);
    assert.equal(schema.additionalProperties, false);
    assert.deepEqual(
      schema.required,
      context.assessQuote ? ["evidence", "keep"] : ["keep"],
    );
    if (context.assessQuote) {
      assert.deepEqual(schema.properties.evidence.required, ["v1"]);
      assert.equal(schema.properties.evidence.additionalProperties, false);
    }
    assert.deepEqual(schema.properties.keep.items.enum, ["v1"]);
    assert.equal(upstream.temperature, 0);
    assert.match(upstream.messages[0].content, /absence of evidence/);
    return Response.json({
      choices: [
        {
          finish_reason: truncated ? "length" : "stop",
          message: {
            content: JSON.stringify(
              context.assessQuote
                ? { evidence: { v1: "" }, keep: [] }
                : { keep: [] },
            ),
          },
        },
      ],
    });
  });
  const ask = (data) =>
    worker.fetch(
      req(
        "/ask",
        { question: "Check evidence", skill: "verifyCoding", context: data },
        token,
      ),
      env,
    );
  assert.equal(
    (await ask({ ...context, candidates: [{ id: "unknown" }] })).status,
    400,
  );
  assert.deepEqual(JSON.parse((await (await ask(context)).json()).answer), {
    keep: [],
  });
  Object.assign(context, { assessQuote: true, confirmedCategory: "Activity" });
  assert.deepEqual(JSON.parse((await (await ask(context)).json()).answer), {
    evidence: { v1: "" },
    keep: [],
  });
  truncated = true;
  assert.equal((await ask(context)).status, 422);
});

test("malformed upstream replies and truncated structured answers use the fallback", async (t) => {
  const { token } = await (
    await worker.fetch(req("/session", { code: env.COURSE_CODE }), env)
  ).json();
  let replies;
  const calls = [];
  t.mock.method(globalThis, "fetch", async (_, options) => {
    calls.push(JSON.parse(options.body).model);
    return replies.shift();
  });
  const answer = (finish_reason) =>
    Response.json({
      choices: [{ finish_reason, message: { content: '{"suggestions":[]}' } }],
    });
  for (const primary of [
    new Response("temporarily unavailable"),
    answer("length"),
  ]) {
    replies = [primary, answer("stop")];
    calls.length = 0;
    const result = await worker.fetch(
      req(
        "/ask",
        { skill: "variables", question: "Which questions?", context: {} },
        token,
      ),
      env,
    );
    assert.equal(result.status, 200);
    assert.deepEqual(calls, ["gemma-26B-MoE", "Qwen3.6-35B-A3B-AWQ-4bit"]);
    assert.equal((await result.json()).model, calls[1]);
  }
  replies = [answer("length"), answer("length")];
  const incomplete = await worker.fetch(
    req(
      "/ask",
      {
        skill: "coding",
        question: "Apply labels",
        context: {
          guide: { mode: "inductive" },
          passages: [{ id: "p1", text: "It took an hour." }],
        },
      },
      token,
    ),
    env,
  );
  assert.equal(incomplete.status, 422);
});

test("a cancelled classroom request does not start a second university request", async (t) => {
  const { token } = await (
    await worker.fetch(req("/session", { code: env.COURSE_CODE }), env)
  ).json();
  const controller = new AbortController();
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (_, { signal }) => {
    calls++;
    controller.abort();
    signal.throwIfAborted();
  });
  const request = new Request(
    req("/ask", { skill: "charts", question: "Explain", context: {} }, token),
    { signal: controller.signal },
  );
  assert.equal((await worker.fetch(request, env)).status, 499);
  assert.equal(calls, 1);
});

test("the coding worker requires a submitted passage ID and still permits no suggested assignments", async (t) => {
  const { token } = await (
    await worker.fetch(req("/session", { code: env.COURSE_CODE }), env)
  ).json();
  const context = {
    guide: {
      mode: "deductive",
      vocabulary: [{ label: "Delay", definition: "An unplanned wait." }],
    },
    passages: [
      { id: "p1", text: "The bus ran late." },
      { id: "p2", text: "I cycled home." },
    ],
  };
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const payload = JSON.parse(options.body),
      schema = payload.response_format.json_schema;
    assert.equal(schema.strict, true);
    const array = schema.schema.properties.suggestions;
    assert.deepEqual(array.items.properties.id.enum, ["p1", "p2"]);
    assert.deepEqual(array.items.properties.code.enum, ["Delay"]);
    assert.equal(array.minItems ?? 0, 0);
    return Response.json({
      choices: [{ message: { content: '{"suggestions":[]}' } }],
    });
  });
  const result = await worker.fetch(
    req(
      "/ask",
      { skill: "coding", question: "Do any labels fit?", context },
      token,
    ),
    env,
  );
  assert.equal(result.status, 200);
  assert.deepEqual(JSON.parse((await result.json()).answer).suggestions, []);
});

test("the coding instructions match the response format for this answer and codebook", async (t) => {
  const { token } = await (
    await worker.fetch(req("/session", { code: env.COURSE_CODE }), env)
  ).json();
  const examined = [];
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const body = JSON.parse(options.body);
    const prompt = body.messages[0].content;
    const fields = body.response_format.json_schema.schema.properties;
    assert.ok(!prompt.includes("{{readingGuidance}}"));
    assert.equal(
      prompt.includes("one short factual paraphrase"),
      !!fields.observations,
    );
    assert.equal(prompt.includes("assess each listed label"), !!fields.support);
    examined.push(Object.keys(fields));
    return Response.json({
      choices: [{ message: { content: '{"suggestions":[]}' } }],
    });
  });
  const guide = {
    mode: "deductive",
    confirmedCategory: "Getting help",
    vocabulary: [{ label: "Staff" }, { label: "Printed manual" }],
  };
  for (const [readBeforeCoding, extracts] of [
    [false, []],
    [true, [{ id: "e1" }]],
    [true, [{ id: "e1" }, { id: "e2" }]],
  ]) {
    const context = {
      guide,
      passages: [{ id: "a", text: "I read the manual.", extracts }],
      readBeforeCoding,
    };
    const response = await worker.fetch(
      req(
        "/ask",
        { skill: "coding", question: "Apply labels", context },
        token,
      ),
      env,
    );
    assert.equal(response.status, 200);
  }
  assert.deepEqual(examined, [
    ["suggestions"],
    ["observations", "suggestions"],
    ["observations", "support", "suggestions"],
  ]);
});
