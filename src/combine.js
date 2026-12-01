import { recognisedOrdinalScale } from "./survey-ordinal.js";
import {
  hasDefinedOptions,
  optionLevels,
  choicesIn,
} from "./survey-answers.js";
import { uid, filteredRows } from "./import.js";
import {
  pendingQualtricsPreviews,
  qualtricsPreviews,
} from "./qualtrics-previews.js";
export function combineTables(left, right, mode, keyLeft, keyRight) {
  const result = structuredClone(left);
  result.rows = structuredClone(filteredRows(left));
  result.rules = [];
  const rightRows = filteredRows(right);
  result.id = uid();
  result.name = left.name + " + " + right.name;
  const requireUnique = (list, label) => {
    if (list.some((s) => !s) || new Set(list).size !== list.length)
      throw Error("Choose complete, unique " + label + ".");
  };
  if (mode === "append") {
    const names = left.fields.map((f) => f.raw),
      byName = new Map(right.fields.map((f) => [f.raw, f]));
    requireUnique(names, "column names");
    if (
      right.fields.length !== names.length ||
      names.some((n) => !byName.has(n))
    )
      throw Error(
        "Appending requires the same named columns. Original tables remain available.",
      );
    for (const field of result.fields.filter((f) =>
      ["ordered", "category", "multiple"].includes(f.type),
    )) {
      const other = byName.get(field.raw);
      const inherit =
        field.type === "category" &&
        !hasDefinedOptions(field) &&
        hasDefinedOptions(other);
      const first = inherit ? other : field;
      const second = inherit ? field : other;
      const options = [
        ...new Set([...optionLevels(first), ...optionLevels(second)]),
      ];
      field.levels =
        field.type === "category" && !hasDefinedOptions(first)
          ? recognisedOrdinalScale(options) || options
          : options;
      if (inherit) field.optionOrderConfirmed = true;
    }
    result.rows.push(
      ...rightRows.map((r) =>
        Object.fromEntries(
          left.fields.map((f) => {
            const origin = byName.get(f.raw);
            const value = r[origin.id];
            if (f.type !== "multiple") return [f.id, value];
            if (!value)
              return [
                f.id,
                origin.checkboxIndicators && value === "" ? "" : null,
              ];
            return [f.id, choicesIn(value, origin).join(f.separator || ";")];
          }),
        ),
      ),
    );
  } else {
    requireUnique(
      rightRows.map((r) => r[keyRight]),
      "identifiers in the related table",
    );
    const map = new Map(rightRows.map((r) => [r[keyRight], r]));
    const added = right.fields
      .filter((f) => f.id !== keyRight)
      .map((f) => ({
        ...f,
        old: f.id,
        id: "j" + uid(),
        label: right.name + " · " + f.label,
        raw: right.name + " · " + f.raw,
      }));
    const joinedIDs = new Map(added.map((field) => [field.old, field.id]));
    joinedIDs.set(keyRight, keyLeft);
    for (const field of added) {
      if (field.checkboxIndicators)
        field.checkboxIndicators = field.checkboxIndicators.map((option) => ({
          ...option,
          id: joinedIDs.get(option.id),
        }));
    }
    for (const r of result.rows) {
      const paired = map.get(r[keyLeft]);
      for (const f of added)
        r[f.id] = paired ? paired[f.old] : f.checkboxIndicators ? null : "";
    }
    result.fields.push(...added);
    result.matchCount = result.rows.filter((r) => map.has(r[keyLeft])).length;
  }
  for (const f of result.fields)
    f.levels = [
      ...new Set([
        ...(["category", "ordered", "multiple"].includes(f.type) ||
        f.answerLabels?.length
          ? optionLevels(f)
          : []),
        ...result.rows.flatMap((row) => choicesIn(row[f.id], f)),
      ]),
    ];
  // The merged table contains only the rows retained in its sources. An
  // unresolved preview in an appended file still needs a decision of its own.
  if (mode === "append" && (left.qual || right.qual)) {
    delete result.previewDecision;
    if (
      qualtricsPreviews(result) &&
      !pendingQualtricsPreviews(left) &&
      !pendingQualtricsPreviews(right)
    )
      result.previewDecision = "keep";
  }
  return result;
}
