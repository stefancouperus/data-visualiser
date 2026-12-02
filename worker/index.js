import tutor from "./data-bot.md";
import charts from "./skills/charts.md";
import codebook from "./skills/codebook.md";
import coding from "./skills/coding.md";
import standardReading from "./skills/code-selection.md";
import closeReading from "./skills/read-coding.md";
import compareReading from "./skills/compare-coding.md";
import verifyCoding from "./skills/verify-coding.md";
import imports from "./skills/import.md";
import regression from "./skills/regression.md";
import recommend from "./skills/recommend.md";
import research from "./skills/research.md";
import variables from "./skills/variables.md";
import { codingFormat } from "./coding-format.js";
const skills = {
  variables,
  research,
  charts,
  coding: coding.replace("{{readingGuidance}}", standardReading.trim()),
  verifyCoding,
  codebook,
  imports,
  regression,
  recommend,
};
const gateway = "https://llm.k8s.rug.nl/v1/chat/completions";
const models = ["gemma-26B-MoE", "Qwen3.6-35B-A3B-AWQ-4bit"];

function chartReadingFormat(panels, intent) {
  if (!Array.isArray(panels) || panels.length < 1 || panels.length > 2) return;
  const choices = {};
  for (const view of panels) {
    const { panel, options } = view || {};
    if (
      !["left", "right"].includes(panel) ||
      Object.hasOwn(choices, panel) ||
      !Array.isArray(options) ||
      !options.length
    )
      return;
    choices[panel] = { type: "integer", enum: options.map((_, i) => i) };
  }
  return {
    type: "json_schema",
    json_schema: {
      name: "verified_chart_reading",
      strict: true,
      schema: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: [intent === "caption" ? "caption" : "answer"],
          },
          readingChoices: {
            type: "object",
            properties: choices,
            required: Object.keys(choices),
            additionalProperties: false,
          },
        },
        required: ["action", "readingChoices"],
        additionalProperties: false,
      },
    },
  };
}

function verificationFormat(ids, assessQuote) {
  const properties = {
    ...(assessQuote && {
      evidence: {
        type: "object",
        additionalProperties: false,
        properties: Object.fromEntries(
          ids.map((id) => [id, { type: "string" }]),
        ),
        required: ids,
      },
    }),
    keep: { type: "array", items: { type: "string", enum: ids } },
  };
  return {
    type: "json_schema",
    json_schema: {
      name: "verified_interview_assignments",
      strict: true,
      schema: {
        type: "object",
        properties,
        required: Object.keys(properties),
        additionalProperties: false,
      },
    },
  };
}

function codebookFormat(context) {
  const text = { type: "string" };
  const fields = { label: text, category: text, definition: text };
  if (Array.isArray(context?.sections) && context.sections.length) {
    const ids = context.sections.map((s) => s.id);
    fields.sectionId = { type: "string", enum: ids };
  }
  return {
    type: "json_schema",
    json_schema: {
      name: "codebook_entries",
      strict: true,
      schema: {
        type: "object",
        properties: {
          entries: {
            type: "array",
            items: {
              type: "object",
              properties: fields,
              required: Object.keys(fields),
              additionalProperties: false,
            },
          },
        },
        required: ["entries"],
        additionalProperties: false,
      },
    },
  };
}

const enc = new TextEncoder();
const hex = (bytes) =>
  Array.from(new Uint8Array(bytes), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
async function sign(text, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(text)));
}
function same(a, b) {
  if (typeof a !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < b.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get("origin"),
      local = env.APP_ORIGIN || "https://stefancouperus.github.io";
    const headers = {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      Vary: "Origin",
    };
    if (origin === local)
      Object.assign(headers, {
        "Access-Control-Allow-Origin": local,
        "Access-Control-Allow-Headers": "Authorization, Content-Type",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
      });
    const reply = (s, data) =>
      new Response(JSON.stringify(data), { status: s, headers });
    if (origin !== local) return reply(403, { error: "Unrecognised website." });
    if (request.method === "OPTIONS")
      return new Response(null, { status: 204, headers });
    const path = new URL(request.url).pathname;
    if (request.method !== "POST" || !["/session", "/ask"].includes(path))
      return reply(404, { error: "Unknown request." });
    if (!env.COURSE_CODE || !env.RUG_API_KEY || !env.SESSION_SECRET)
      return reply(503, { error: "The tutor has not been configured yet." });
    if (Number(request.headers.get("content-length")) > 160000)
      return reply(413, { error: "Choose a smaller selection." });
    try {
      const raw = await request.text();
      if (raw.length > 140000)
        return reply(413, { error: "Choose a smaller selection." });
      let data;
      try {
        data = JSON.parse(raw);
      } catch {
        return reply(400, { error: "Invalid request." });
      }
      if (path === "/session") {
        const allowed = await env.ACCESS_LIMIT.limit({
          key: request.headers.get("CF-Connecting-IP") || "class",
        });
        if (!allowed.success)
          return reply(429, {
            error: "Too many attempts. Try again in a minute.",
          });
        if (!same(String(data.code || ""), env.COURSE_CODE))
          return reply(403, { error: "Check the course code." });
        const claims = crypto.randomUUID() + "." + (Date.now() + 12 * 3600000);
        return reply(200, {
          token: claims + "." + (await sign(claims, env.SESSION_SECRET)),
        });
      }
      const [id, exp, mac] = String(request.headers.get("Authorization") || "")
        .replace(/^Bearer /, "")
        .split(".");
      if (
        !mac ||
        Number(exp) < Date.now() ||
        !same(mac, await sign(id + "." + exp, env.SESSION_SECRET))
      )
        return reply(401, { error: "Enter your course code again." });
      if (!(await env.CHAT_LIMIT.limit({ key: id })).success)
        return reply(429, {
          error: "Please allow a minute before sending more questions.",
        });
      if (
        !Object.hasOwn(skills, data.skill) ||
        typeof data.question !== "string" ||
        data.question.length > 4000
      )
        return reply(400, { error: "Choose a task and a shorter question." });
      let verification;
      if (data.skill === "verifyCoding") {
        const candidates = data.context?.candidates;
        if (
          !Array.isArray(candidates) ||
          !candidates.length ||
          candidates.length > 12 ||
          candidates.some((c, i) => c?.id !== "v" + (i + 1))
        )
          return reply(400, {
            error: "Select a valid batch of coding suggestions.",
          });
        verification = verificationFormat(
          candidates.map((c) => c.id),
          Boolean(
            data.context.confirmedCategory && data.context.assessQuote === true,
          ),
        );
      }
      let responseFormat = verification;
      if (data.skill === "coding") {
        responseFormat = codingFormat(data.context);
        if (!responseFormat)
          return reply(400, {
            error:
              "Select passages and review your coding method before requesting suggestions.",
          });
      }
      if (data.skill === "codebook")
        responseFormat = codebookFormat(data.context);
      if (data.skill === "recommend" && data.context?.chartReadings) {
        responseFormat = chartReadingFormat(
          data.context.chartReadings,
          data.context.requestedOutput,
        );
        if (!responseFormat)
          return reply(400, { error: "Choose a displayed chart to read." });
      }
      let instruction = skills[data.skill];
      if (data.skill === "recommend")
        instruction = [charts, regression, recommend].join("\n");
      if (
        data.skill === "coding" &&
        responseFormat.json_schema.schema.properties.observations
      ) {
        const guidance = responseFormat.json_schema.schema.properties.support
          ? closeReading.trim() + "\n\n" + compareReading.trim()
          : closeReading.trim();
        instruction = coding.replace("{{readingGuidance}}", guidance);
      }
      const messages = [
        {
          role: "system",
          content:
            tutor +
            "\n" +
            instruction +
            "\nHelp mode: " +
            (["guided", "request", "hints"].includes(data.mode)
              ? data.mode
              : "hints"),
        },
        {
          role: "user",
          content: JSON.stringify({
            question: data.question,
            context: data.context,
            previousTurns: Array.isArray(data.history)
              ? data.history.slice(-4)
              : [],
          }),
        },
      ];
      for (const model of models) {
        if (request.signal.aborted)
          return reply(499, { error: "Request cancelled." });
        let choice;
        try {
          const upstream = await fetch(gateway, {
            method: "POST",
            headers: {
              Authorization: "Bearer " + env.RUG_API_KEY,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              model,
              messages,
              temperature: responseFormat ? 0 : 0.3,
              ...(responseFormat && { response_format: responseFormat }),
              max_tokens:
                data.skill === "codebook"
                  ? 6000
                  : ["coding", "variables"].includes(data.skill)
                    ? 2400
                    : 950,
            }),
            signal: AbortSignal.any([
              request.signal,
              AbortSignal.timeout(75000),
            ]),
          });
          if (upstream.status === 429 || upstream.status >= 500) {
            await upstream.body?.cancel();
            continue;
          }
          if (!upstream.ok)
            return reply(502, {
              error: "The university gateway could not process this request.",
            });
          choice = (await upstream.json())?.choices?.[0];
        } catch {
          if (request.signal.aborted)
            return reply(499, { error: "Request cancelled." });
          continue;
        }
        if (verification && choice?.finish_reason === "length")
          return reply(422, {
            error:
              "The evidence check returned an incomplete verdict. Retry this batch.",
          });
        if (data.skill === "codebook" && choice?.finish_reason === "length")
          return reply(422, {
            error:
              "The draft exceeded the response limit. Upload a shorter codebook section containing your coding labels and definitions.",
          });
        if (
          choice?.finish_reason === "length" &&
          ["coding", "variables", "recommend"].includes(data.skill)
        ) {
          if (model !== models.at(-1)) continue;
          return reply(422, {
            error:
              "The bot could not finish this selection. Try fewer questions or passages at once.",
          });
        }
        const answer = choice?.message?.content;
        if (typeof answer === "string" && answer.trim())
          return reply(200, { answer, model });
      }
      return reply(503, {
        error:
          "The university models are busy. Your project is available while you wait.",
      });
    } catch {
      return reply(500, {
        error: "The tutor could not complete this request.",
      });
    }
  },
};
