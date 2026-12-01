// SVGs are also drawn off-screen for export. Measure in the actual chart font
// so the preview and the downloaded figure reserve the same space for names.
export function figureLabels(root, theme) {
  const context = root
    .node()
    .ownerDocument.createElement("canvas")
    .getContext("2d");
  const widths = new Map();
  let right = 0;
  function measure(value, size = 14, weight = 400) {
    const font = weight + " " + size * theme.scale + "px " + theme.font;
    const key = font + "\n" + value;
    if (!widths.has(key)) {
      context.font = font;
      widths.set(
        key,
        Math.ceil(context.measureText(String(value ?? "")).width),
      );
    }
    return widths.get(key);
  }
  function reserve(value, x, size, weight, anchor = "start") {
    if (anchor !== "end")
      right = Math.max(
        right,
        x + measure(value, size, weight) * (anchor === "middle" ? 0.5 : 1),
      );
  }
  function widest(values, size, weight) {
    let result = 0;
    for (const value of values)
      result = Math.max(result, measure(value, size, weight));
    return result;
  }
  function edge(x) {
    right = Math.max(right, x);
  }
  return { measure, widest, reserve, edge, right: () => right };
}
