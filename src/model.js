import { Matrix, SingularValueDecomposition, inverse } from "ml-matrix";
import jStat from "jstat";
import { numericAnswer } from "./survey-answers.js";
const sigmoid = (x) => 1 / (1 + Math.exp(-Math.max(-35, Math.min(35, x))));
export function fitModel(
  table,
  rows,
  { outcome, predictors, positive, interaction = false },
) {
  const fields = table.fields,
    field = (k) => fields.find((f) => f.id === k),
    yField = field(outcome);
  if (!yField || !predictors.length || predictors.includes(outcome))
    throw Error("Select an outcome and at least one different predictor.");
  if (
    [outcome, ...predictors].some((key) => field(key)?.roles?.includes("open"))
  )
    throw Error(
      "Code written answers into themes before comparing them. Choose a closed question for this model.",
    );
  const checkbox = predictors.map(field).find((f) => f?.type === "multiple");
  if (checkbox)
    throw Error(
      "People can tick several answers to “" +
        checkbox.label +
        "”. Remove it from the factors and choose an individual option column or a single-answer question.",
    );
  const used = rows.filter((r) =>
    [outcome, ...predictors].every(
      (k) =>
        r[k] != null &&
        r[k] !== "" &&
        (field(k).type !== "number" || Number.isFinite(numericAnswer(r[k]))),
    ),
  );
  if (used.length < 3) throw Error("There are too few complete observations.");
  const yLevels = [...new Set(used.map((r) => r[outcome]))],
    logistic = yField.type !== "number";
  if (logistic && (yLevels.length !== 2 || !yLevels.includes(positive)))
    throw Error(
      "For logistic regression select a binary outcome and the event to model. For a numerical outcome, check its column type under Questions and roles → Import settings.",
    );
  const specs = predictors.map((k) => {
    const f = field(k),
      numeric = f.type === "number",
      values = [...new Set(used.map((r) => (numeric ? Number(r[k]) : r[k])))];
    if (values.length < 2)
      throw Error(
        "“" +
          f.label +
          "” has only one value in the complete records. Remove it or change the filter before fitting the model.",
      );
    if (numeric) {
      // Take differences before averaging. A change of calendar origin should
      // not affect the fitted design, including its interaction columns.
      const offset = values[0];
      const center =
        offset +
        used.reduce((sum, r) => sum + (Number(r[k]) - offset), 0) / used.length;
      const scale = Math.sqrt(
        used.reduce((sum, r) => sum + (Number(r[k]) - center) ** 2, 0) /
          used.length,
      );
      return {
        k,
        f,
        levels: values,
        held: center,
        terms: [
          {
            name: f.label,
            center,
            scale,
            fn: (r) => (Number(r[k]) - center) / scale,
          },
        ],
      };
    }
    return {
      k,
      f,
      levels: values,
      held: values[0],
      terms: values.slice(1).map((v) => ({
        name: f.label + " = " + v,
        center: 0,
        scale: 1,
        fn: (r) => +(r[k] === v),
      })),
    };
  });
  const termCount =
    1 +
    specs.reduce((n, s) => n + s.terms.length, 0) +
    (interaction && specs.length >= 2
      ? specs[0].terms.length * specs[1].terms.length
      : 0);
  if (termCount > 45 || termCount >= used.length)
    throw Error(
      "The model needs more complete records or fewer predictor categories.",
    );
  const terms = [
    { name: "Intercept", fn: () => 1 },
    ...specs.flatMap((s) => s.terms),
  ];
  // Each column expresses one fitted term in the original predictor units.
  // This also transforms the covariance used for the reported intervals.
  const originalUnits = Matrix.eye(termCount);
  for (let i = 1; i < terms.length; i++) {
    const { center, scale } = terms[i];
    originalUnits.set(0, i, -center / scale);
    originalUnits.set(i, i, 1 / scale);
  }
  if (interaction && specs.length >= 2)
    for (const a of specs[0].terms)
      for (const b of specs[1].terms) {
        const i = terms.length;
        const weight = 1 / (a.scale * b.scale);
        originalUnits.set(0, i, a.center * b.center * weight);
        originalUnits.set(terms.indexOf(a), i, -b.center * weight);
        originalUnits.set(terms.indexOf(b), i, -a.center * weight);
        originalUnits.set(i, i, weight);
        terms.push({
          name: a.name + " × " + b.name,
          fn: (r) => a.fn(r) * b.fn(r),
        });
      }
  if (used.length <= terms.length || terms.length < 2 || terms.length > 45)
    throw Error(
      "The model has too few independent observations for these terms. Reduce the predictors or inspect the group counts.",
    );
  const X = new Matrix(used.map((r) => terms.map((t) => t.fn(r)))),
    y = Matrix.columnVector(
      used.map((r) =>
        logistic ? +(r[outcome] === positive) : Number(r[outcome]),
      ),
    );
  if (
    new SingularValueDecomposition(X, {
      autoTranspose: true,
      computeLeftSingularVectors: false,
      computeRightSingularVectors: false,
    }).rank < X.columns
  )
    throw Error(
      "Some predictors duplicate one another or have no independent variation.",
    );
  const Xt = X.transpose();
  let coef, cov, fit;
  if (!logistic) {
    cov = inverse(Xt.mmul(X));
    coef = cov.mmul(Xt.mmul(y));
    fit = X.mmul(coef).to1DArray();
    const rss = fit.reduce((s, v, i) => s + (v - y.get(i, 0)) ** 2, 0);
    cov.mul(rss / (used.length - terms.length));
  } else {
    coef = Matrix.zeros(X.columns, 1);
    let converged = false;
    for (let i = 0; i < 50; i++) {
      const p = X.mmul(coef).to1DArray().map(sigmoid),
        wx = X.clone();
      p.forEach((v, j) => wx.mulRow(j, Math.max(v * (1 - v), 1e-12)));
      cov = inverse(Xt.mmul(wx));
      const residual = Matrix.columnVector(p.map((v, j) => y.get(j, 0) - v));
      const delta = cov.mmul(Xt.mmul(residual));
      coef.add(delta);
      if (Math.max(...delta.to1DArray().map(Math.abs)) < 1e-7) {
        converged = true;
        break;
      }
    }
    if (
      !converged ||
      coef.to1DArray().some((x) => !Number.isFinite(x) || Math.abs(x) > 30)
    )
      throw Error(
        "The logistic estimate is unstable or separated. Try fewer predictors or show observed counts.",
      );
    fit = X.mmul(coef).to1DArray().map(sigmoid);
  }
  const crit = logistic
    ? 1.959964
    : jStat.studentt.inv(0.975, used.length - terms.length);
  const reported = originalUnits.mmul(coef);
  const reportedCov = originalUnits.mmul(cov).mmul(originalUnits.transpose());
  const coefficients = reported.to1DArray().map((v, i) => {
    const se = Math.sqrt(reportedCov.get(i, i));
    return {
      term: terms[i].name,
      estimate: v,
      low: v - crit * se,
      high: v + crit * se,
    };
  });
  const base = Object.fromEntries(specs.map((s) => [s.k, s.held]));
  const s = specs[0],
    sorted = s.levels.map(Number).sort((a, b) => a - b);
  const values =
    s.f.type === "number"
      ? Array.from(
          { length: Math.min(8, sorted.length) },
          (_, i) =>
            sorted[
              Math.round(
                (i * (sorted.length - 1)) / (Math.min(8, sorted.length) - 1),
              )
            ],
        )
      : s.levels;
  const predictions = [...new Set(values)].map((v) => {
    const r = { ...base, [s.k]: v },
      x = Matrix.rowVector(terms.map((t) => t.fn(r))),
      z = x.mmul(coef).get(0, 0),
      se = Math.sqrt(x.mmul(cov).mmul(x.transpose()).get(0, 0));
    const transform = logistic ? sigmoid : (a) => a;
    return {
      label: String(v),
      value: transform(z),
      low: transform(z - crit * se),
      high: transform(z + crit * se),
    };
  });
  const observed = y.to1DArray(),
    mean = observed.reduce((s, n) => s + n, 0) / observed.length;
  const rss = observed.reduce((s, n, i) => s + (n - fit[i]) ** 2, 0),
    tss = observed.reduce((s, n) => s + (n - mean) ** 2, 0);
  const clipped = fit.map((p) => Math.max(1e-12, Math.min(1 - 1e-12, p)));
  const diagnostics = logistic
    ? {
        Events: observed.reduce((s, n) => s + n, 0),
        "Non-events": observed.filter((n) => !n).length,
        "Mean squared probability error": rss / used.length,
        "Log likelihood": observed.reduce(
          (s, n, i) =>
            s + n * Math.log(clipped[i]) + (1 - n) * Math.log(1 - clipped[i]),
          0,
        ),
      }
    : {
        "R squared": tss > 0 ? 1 - rss / tss : null,
        "Residual standard error": Math.sqrt(
          rss / (used.length - terms.length),
        ),
      };
  return {
    diagnostics,
    method: logistic ? "Logistic regression" : "Linear regression",
    event: logistic ? positive : "",
    n: used.length,
    excluded: rows.length - used.length,
    coefficients,
    predictions,
    predictor: s.f.label,
    numericalPredictor: s.f.type === "number",
    ...(s.f.type === "number" &&
      sorted.every(Number.isSafeInteger) && {
        integerPredictorExtent: [sorted[0], sorted.at(-1)],
      }),
    held: specs
      .slice(1)
      .map((q) => q.f.label + " = " + String(base[q.k]))
      .join(", "),
    reference: specs
      .filter((q) => q.f.type !== "number")
      .map((q) => q.f.label + " = " + q.levels[0])
      .join(", "),
    df: used.length - X.columns,
  };
}
