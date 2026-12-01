function interactiveWord(mark, record, interactive) {
  const count = record.n + (record.n === 1 ? " occurrence" : " occurrences");
  if (interactive)
    mark
      .attr("data-counted-word", record.label)
      .attr("role", "button")
      .attr("tabindex", 0)
      .attr("cursor", "pointer")
      .attr(
        "aria-label",
        record.label + ", " + count + ". Read matching passages.",
      );
  mark.append("title").text(record.label + " · " + count);
}

export function drawWordTable({
  root,
  records,
  w,
  margin,
  pos,
  theme,
  interactive,
  sourcesLabel,
  named,
  textSpace,
}) {
  const headers = ["Word", "Occurrences", "Passages", sourcesLabel].map((key) =>
    named("headers", key),
  );
  const em = theme.axis / theme.scale;
  const words = records.map((r) => named("words", r.label));
  let end =
    margin +
    Math.max(
      textSpace.widest(words, em),
      textSpace.measure(headers[0], em, 650),
    );
  const countsX = [w * 0.59, w * 0.76, w - margin].map((x, i) => {
    end = Math.max(x, end + 16 + textSpace.measure(headers[i + 1], em, 650));
    return end;
  });
  textSpace.edge(end);
  function row(values, y, bold) {
    const line = root
      .append("g")
      .attr("font-size", theme.axis)
      .attr("font-weight", bold ? 650 : 400);
    for (const [index, value] of values.entries()) {
      line
        .append("text")
        .attr("x", index ? countsX[index - 1] : margin)
        .attr("y", y)
        .attr("text-anchor", index ? "end" : "start")
        .text(value);
    }
    return line;
  }
  row(headers, pos, true);
  pos += theme.row;
  for (const [i, r] of records.entries()) {
    const group = row(
      [words[i], r.n, r.passageCount, r.sourceCount],
      pos,
      false,
    );
    interactiveWord(group, r, interactive);
    pos += theme.row;
  }
  return pos;
}
