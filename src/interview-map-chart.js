import { scaleLinear } from "d3";

// One shared row key keeps long or repeated codebook labels identifiable in
// the overlap matrix. A sequence always keeps the original passage order.
export function drawInterviewMap({
  root,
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
  const names = new Map(
    rows.map((row, i) => [row, String.fromCharCode(65 + i)]),
  );
  const left = Math.min(width * 0.34, 230);
  const cellWidth = (width - margin * 2 - left) / columns.length;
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
  caption("Rows · " + field("axisY", analysis.matrixAxes[0]));
  caption("Columns · " + field("axisX", analysis.matrixAxes[1]));
  const heading = sequence
    ? "Passage numbers run from the beginning to the end of the included material."
    : "Match each column letter to its row. The diagonal shows the total for that label.";
  caption(heading, 12);
  pos += 7;
  const headers = columns.map((column) =>
    wrapText(
      sequence ? column : names.get(column),
      cellWidth - 3,
      11 * theme.scale,
      650,
      theme.font,
    ),
  );
  for (const [i, lines] of headers.entries())
    lines.forEach((part, line) =>
      text(
        frame,
        part,
        margin + left + (i + 0.5) * cellWidth,
        pos + line * 14 * theme.scale,
        11,
        "middle",
        650,
      ),
    );
  pos +=
    (Math.max(1, ...headers.map((lines) => lines.length)) - 1) *
      14 *
      theme.scale +
    7;
  const lookup = new Map(
    analysis.records.map((cell, i) => [
      JSON.stringify([cell.group, cell.label]),
      { cell, i },
    ]),
  );
  for (const row of rows) {
    const rowName = named("groups", row);
    const rowCaption = (sequence ? "" : names.get(row) + " · ") + rowName;
    const lines = wrapText(
      rowCaption,
      left - 10,
      12 * theme.scale,
      600,
      theme.font,
    );
    const lineHeight = 15 * theme.scale;
    const h = Math.max(32 * theme.scale, lines.length * lineHeight + 10);
    const y = pos + (h - lines.length * lineHeight) / 2 + 11 * theme.scale;
    lines.forEach((line, i) =>
      text(frame, line, margin, y + i * lineHeight, 12, "start", 600),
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
