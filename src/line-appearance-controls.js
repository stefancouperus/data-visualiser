import { figurePresentation } from "./figure-edits.js";
import {
  lineOverrides,
  linePatterns,
  lineSeries,
  lineSymbols,
} from "./line-appearance.js";
import { formselect, get, opts } from "./ui.js";

export function lineAppearanceControls(analysis, view) {
  const series = lineSeries(analysis, view);
  if (!series.length) return null;
  const { named } = figurePresentation(analysis, view);
  const initial = view.lineAppearance || {};
  const legacyPattern =
    initial.pattern === undefined || initial.pattern === "legacy";
  const legacySymbol =
    initial.symbol === undefined || initial.symbol === "legacy";
  const ordered = !analysis.surveyProfile || analysis.surveyProfile.ordered;
  const symbols = ordered
    ? lineSymbols
    : lineSymbols.filter(([id]) => id !== "none");
  const inherit = ["", "Use the shared choice"];
  const overrides = lineOverrides(initial);
  const editOne = series.length > 1;
  const patternSelect = ordered
    ? formselect(
        "line-pattern",
        "Line type",
        [
          ...(legacyPattern ? [["legacy", "Original line pattern"]] : []),
          ...linePatterns,
        ],
        initial.pattern || "legacy",
      )
    : "";
  const markup = `<fieldset class="line-appearance"><legend>Lines and points</legend>
    <div class="formgrid">${formselect(
      "line-colours",
      "Line colours",
      [
        ["palette", "Different palette colours"],
        ["one", "One colour for all lines"],
      ],
      initial.colour || "palette",
    )}
    ${patternSelect}
    ${formselect("line-symbol", "Point symbol", [...(legacySymbol ? [["legacy", "Original point symbols"]] : []), ...symbols], initial.symbol || "legacy")}</div>
    ${!ordered ? "<small>These answer categories are shown as separate points.</small>" : ""}
    ${
      editOne
        ? `<details id="line-series-controls"><summary>Adjust individual lines</summary><p>A choice here overrides the shared setting for this line. Select “Use the shared choice” to reset it.</p>
      ${formselect(
        "line-series",
        "Choose a line",
        series.map((s, i) => [String(i), named(s.dimension, s.value)]),
        "0",
      )}
      <div class="formgrid">${formselect("series-colour", "Colour for this line", [inherit], "")}
      ${ordered ? formselect("series-pattern", "Type for this line", [inherit, ...linePatterns.filter(([k]) => k !== "vary")], "") : ""}
      ${formselect("series-symbol", "Symbol for this line", [inherit, ...symbols.filter(([k]) => k !== "vary")], "")}</div></details>`
        : ""
    }</fieldset>`;
  function currentKey() {
    return series[Number(get("line-series").value)].key;
  }
  function update(scheme, target) {
    if (!editOne) return;
    const key = currentKey();
    const row = overrides.get(key) || { key };
    if (target?.id.startsWith("series-")) {
      const field = target.id.slice("series-".length);
      if (target.value === "") delete row[field];
      else
        row[field] = field === "colour" ? Number(target.value) : target.value;
      if (Object.keys(row).length > 1) overrides.set(key, row);
      else overrides.delete(key);
    }
    const swatches = scheme.series.map((_, i) => [
      String(i),
      i + 1 + " · " + scheme.colourNames[i],
    ]);
    get("series-colour").innerHTML = opts(
      [inherit, ...swatches],
      String(row.colour ?? ""),
    );
    if (ordered) get("series-pattern").value = row.pattern || "";
    get("series-symbol").value = row.symbol || "";
  }
  function read() {
    return {
      colour: get("line-colours").value,
      pattern: ordered
        ? get("line-pattern").value
        : initial.pattern || "legacy",
      symbol: get("line-symbol").value,
      ...(overrides.size ? { overrides: [...overrides.values()] } : {}),
    };
  }
  return { markup, read, update };
}
