import assert from "node:assert/strict";
import test from "node:test";
import { fitModel } from "../src/model.js";

const field = (id, type) => ({ id, label: id, type });
function close(actual, expected) {
  assert.ok(
    Math.abs(actual - expected) < 1e-8 * Math.max(1, Math.abs(expected)),
    `expected ${expected}, received ${actual}`,
  );
}

test("calendar years give the same logistic probabilities, intervals and per-year coefficient as elapsed years", () => {
  const table = {
    fields: [field("year", "number"), field("support", "category")],
  };
  for (const origin of [0, 2000]) {
    const rows = Array.from({ length: 20 }, (_, i) => ({
      year: String(origin + Math.floor(i / 10)),
      support: i % 10 < (i < 10 ? 2 : 8) ? "Yes" : "No",
    }));
    rows.push({ year: String(origin + 0.5), support: "" });
    const m = fitModel(table, rows, {
      outcome: "support",
      predictors: ["year"],
      positive: "Yes",
    });
    assert.deepEqual(m.integerPredictorExtent, [origin, origin + 1]);
    assert.equal(m.excluded, 1);
    const logOdds = Math.log(4),
      critical = 1.959964;
    const variance = 1 / 2 + 1 / 8;
    const intercept = -logOdds - origin * 2 * logOdds;
    close(m.coefficients[0].estimate, intercept);
    close(
      m.coefficients[0].low,
      intercept -
        critical * Math.sqrt(variance * ((1 + origin) ** 2 + origin ** 2)),
    );
    close(m.coefficients[1].estimate, 2 * logOdds);
    close(
      m.coefficients[1].high,
      2 * logOdds + critical * Math.sqrt(2 * variance),
    );
    for (const [j, probability] of [0.2, 0.8].entries()) {
      const pred = m.predictions[j];
      assert.equal(pred.label, String(origin + j));
      close(pred.value, probability);
      const logit = Math.log(probability / (1 - probability));
      for (const [key, sign] of [
        ["low", -1],
        ["high", 1],
      ]) {
        close(
          pred[key],
          1 / (1 + Math.exp(-(logit + sign * critical * Math.sqrt(variance)))),
        );
      }
    }
  }
});

test("centred numeric and category interaction terms retain their raw-unit interpretation", () => {
  for (const category of [false, true]) {
    const table = {
      fields: [
        field("year", "number"),
        field("other", category ? "category" : "number"),
        field("score", "number"),
      ],
    };
    const origin = 2000;
    const offset = category ? 0 : 17;
    const rows = [];
    for (const elapsed of [0, 1, 2])
      for (const group of [0, 1])
        for (const noise of [-0.5, 0.5]) {
          rows.push({
            year: origin + elapsed,
            other: category ? ["A", "B"][group] : offset + group,
            score: 10 + 3 * elapsed + 4 * group + 0.5 * elapsed * group + noise,
          });
        }
    const m = fitModel(table, rows, {
      outcome: "score",
      predictors: ["year", "other"],
      interaction: true,
    });
    const expected = [
      10 - 3 * origin - 4 * offset + 0.5 * origin * offset,
      3 - 0.5 * offset,
      4 - 0.5 * origin,
      0.5,
    ];
    for (const [i, c] of m.coefficients.entries()) {
      close(c.estimate, expected[i]);
      assert.ok(c.low < c.estimate && c.estimate < c.high);
    }
    for (const [year, p] of m.predictions.entries()) {
      const held = category ? 0 : 0.5;
      close(p.value, 10 + 3 * year + 4 * held + 0.5 * year * held);
    }
  }
});

test("year rescaling preserves safeguards against separation and redundant predictors", () => {
  const table = {
    fields: [
      field("year", "number"),
      field("copy", "number"),
      field("answer", "category"),
    ],
  };
  const rows = Array.from({ length: 20 }, (_, i) => ({
    year: 2000 + (i % 2),
    copy: i % 2,
    answer: i % 2 ? "Yes" : "No",
  }));
  const spec = { outcome: "answer", predictors: ["year"], positive: "Yes" };
  assert.throws(() => fitModel(table, rows, spec), /unstable or separated/);
  assert.throws(
    () => fitModel(table, rows, { ...spec, predictors: ["year", "copy"] }),
    /no independent variation/,
  );
});
