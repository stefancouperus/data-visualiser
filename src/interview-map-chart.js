import { scaleLinear } from "d3";

// One shared row key keeps long or repeated codebook labels identifiable in
// the overlap matrix. A sequence always keeps the original passage order.
export function drawInterviewMap({
  root,
  wording,
  analysis,
  width,
  margin,
  pos,
  theme,
  scheme,
  named,
  order,
  field,
  wrapText,
  textSpace,
  interactive,
  readableText,
  paper,
}) {
  const rows = order("groups", analysis.selectedLabels);
  const sequence = analysis.interviewMap === "sequence";
  const columns = sequence
    ? [...new Set(analysis.records.map((r) => r.label))]
    : rows;
  if (!columns.length) return pos;
  const rowNames = rows.map((row) => named("groups", row));
  const headings = columns.map((column) =>
    sequence ? column : named("groups", column),
  );
  const left = Math.max(
    Math.min(width * 0.34, 230),
    textSpace.widest(rowNames, 12, 600) + 12,
  );
  const cellWidth = Math.max(
    (width - margin * 2 - left) / columns.length,
    28 * theme.scale,
  );
  textSpace.edge(margin + left + cellWidth * columns.length);
  const frame = root
    .append("g")
    .attr("data-interview-map", analysis.interviewMap);
  const heat = scaleLinear([0, 0.5, 1], scheme.ramp);
  const max = Math.max(1, ...analysis.records.map((r) => r.n));
  const text = (
    parent,
    value,
    x,
    y,
    size = 12,
    anchor = "start",
    weight = 400,
  ) =>
    parent
      .append("text")
      .attr("x", x)
      .attr("y", y)
      .attr("text-anchor", anchor)
      .attr("font-size", size * theme.scale)
      .attr("font-weight", weight)
      .text(value);
  const caption = (value, size = 13) => {
    for (const line of wrapText(
      value,
      width - 2 * margin,
      size * theme.scale,
      600,
      theme.font,
    )) {
      text(frame, line, margin, pos, size, "start", 600);
      pos += (size + 5) * theme.scale;
    }
  };
  const rowAxis = field("axisY", analysis.matrixAxes[0]);
  const columnAxis = field("axisX", analysis.matrixAxes[1]);
  if (rowAxis) caption("Rows · " + rowAxis);
  if (columnAxis) caption("Columns · " + columnAxis);
  const heading = sequence
    ? "Passage numbers run from the beginning to the end of the included material."
    : "Read across a row to see which themes overlap. The diagonal shows the total for that theme.";
  const intro = wording("intro", "Explanation above the plot", heading);
  if (intro) caption(intro, 12);
  pos += 7;
  const longest = textSpace.widest(headings, 11, 650);
  const turnLabels = longest + 8 > cellWidth;
  pos += turnLabels ? longest : 0;
  headings.forEach((name, i) => {
    const x = margin + left + (i + 0.5) * cellWidth;
    const tick = text(
      frame,
      name,
      x,
      pos,
      11,
      turnLabels ? "start" : "middle",
      650,
    );
    if (turnLabels) tick.attr("transform", `rotate(-90 ${x} ${pos})`);
  });
  pos += 9 * theme.scale;
  const lookup = new Map(
    analysis.records.map((cell, i) => [
      JSON.stringify([cell.group, cell.label]),
      { cell, i },
    ]),
  );
  for (const row of rows) {
    const rowName = named("groups", row);
    const h = 32 * theme.scale;
    text(
      frame,
      rowName,
      margin,
      pos + h / 2 + 4 * theme.scale,
      12,
      "start",
      600,
    );
    columns.forEach((column, j) => {
      const { cell, i } = lookup.get(JSON.stringify([row, column]));
      const x = margin + left + j * cellWidth;
      const name = sequence
        ? rowName + " · included passage " + column
        : rowName + " · " + named("groups", column);
      const description =
        name +
        " · " +
        cell.n +
        " of " +
        cell.den +
        " " +
        (analysis.mapUnit === "interviews" ? "interviews" : "passages");
      const colour = cell.n ? heat(cell.n / max) : paper;
      const node = frame
        .append("g")
        .attr("data-pattern-row", i)
        .attr("data-map-theme", row)
        .attr("data-map-column", column)
        .attr("role", interactive ? "button" : null)
        .attr("tabindex", interactive ? 0 : null)
        .attr("cursor", interactive ? "pointer" : null)
        .attr(
          "aria-label",
          interactive ? "Read evidence: " + description : null,
        );
      node.append("title").text(description);
      node
        .append("rect")
        .attr("x", x + 1)
        .attr("y", pos + 1)
        .attr("width", cellWidth - 2)
        .attr("height", h - 2)
        .attr("rx", theme.radius)
        .attr(
          "stroke",
          !sequence && row === column ? scheme.series[0] : scheme.ramp[0],
        )
        .attr("fill", colour);
      text(
        node,
        cell.n,
        x + cellWidth / 2,
        pos + h / 2 + 4 * theme.scale,
        12,
        "middle",
        cell.n ? 600 : 400,
      ).attr("fill", readableText(colour));
    });
    pos += h;
  }
  return pos + 18;
}
