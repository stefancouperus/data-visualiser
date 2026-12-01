// Wilke's Directory of visualizations groups charts by the question they answer.
// A heatmap or a bar can show counts or shares. Use the plotted unit to decide.
const labels = {
  amounts: "Amounts",
  proportions: "Proportions",
  distributions: "Distributions",
  relationships: "x–y relationships",
};
const purpose = (id, question) => ({ id, label: labels[id], question });

export function chartPurpose(d, v, chart = v.chart) {
  if (chart === "excerpts") return null;
  if (chart === "profile")
    return purpose(
      "distributions",
      "How similar are the shares choosing each answer on the same response scale?",
    );
  if (chart === "overlap")
    return purpose(
      "amounts",
      v.patternMode === "interviews"
        ? "How many interviews contain both labels, even in separate passages?"
        : "How many original passages carry both labels?",
    );
  if (chart === "sequence")
    return purpose(
      "distributions",
      "Where in this interview do the selected labels occur?",
    );
  if (chart === "cumulative")
    return purpose(
      "distributions",
      "What percentage of numerical answers are at or below each value?",
    );
  if (chart === "hist" || chart === "box")
    return purpose(
      "distributions",
      v.y && v.task !== "one"
        ? "How does the spread of numerical answers differ between groups?"
        : "Where do numerical answers cluster, and how widely do they vary?",
    );
  if (chart === "density")
    return purpose(
      "relationships",
      "Which ranges of the two numerical answers occur together most often?",
    );
  if (chart === "scatter" || chart === "line" || chart === "model")
    return purpose(
      "relationships",
      chart === "model"
        ? "How does the predicted outcome change with the selected factors?"
        : "How does one recorded value vary with the other?",
    );
  if (d.kind === "table") {
    if (v.task === "patterns") {
      if (v.patternMode === "together")
        return v.groupBy
          ? purpose(
              "proportions",
              "Within each group, what share of people answering all the questions gave each combination?",
            )
          : purpose(
              "amounts",
              "How many respondents gave each combination of answers?",
            );
      if (v.groupBy && v.percentBase === "answer")
        return purpose(
          "proportions",
          "Among people who gave each answer and have a recorded group, what share came from each group?",
        );
      return purpose(
        "proportions",
        v.groupBy
          ? "Within each group, what share of the people answering a question chose each option?"
          : "What share of the people answering each question chose each option?",
      );
    }
    if (chart === "stack" || chart === "gap" || v.measure === "percent")
      return purpose(
        "proportions",
        v.y && v.task !== "one"
          ? "Within each group, what share of the valid answers included each option?"
          : "What share of the valid responses included each answer?",
      );
    return purpose("amounts", "How many records contain each answer?");
  }
  if (v.task === "words")
    return purpose(
      "amounts",
      "How often did each word appear in the selected passages?",
    );
  const source = d.openAnswers
    ? "written answer"
    : d.textPurpose === "documents"
      ? "document"
      : "interview";
  const multiple = source + "s";
  if (v.task === "patterns" && v.patternMode === "sources") {
    const measure = v.groupBy
      ? v.themeUnit || "interviews"
      : v.sourceMeasure || "count";
    if (measure === "themeShare")
      return purpose(
        "proportions",
        "Of the passages carrying each theme, what share came from each " +
          (v.groupBy ? "group" : source) +
          "?",
      );
    if (v.groupBy && measure === "interviews")
      return purpose(
        "proportions",
        "What share of the " + multiple + " in each group mention each theme?",
      );
    if (v.groupBy || measure === "percent")
      return purpose(
        "proportions",
        "What share of the included passages in each " +
          (v.groupBy ? "group" : source) +
          " carry each theme?",
      );
    return purpose(
      "amounts",
      "How many passages in each " + source + " carry each theme?",
    );
  }
  if (v.task === "two" || v.task === "patterns") {
    const unit =
      v.patternMode === "interviews" ||
      (v.task === "two" && v.measure === "sources")
        ? multiple
        : "passages";
    return v.task === "patterns" && v.groupBy
      ? purpose(
          "proportions",
          "Within each group, what share of " +
            unit +
            " contain each combination of themes?",
        )
      : purpose(
          "amounts",
          "How many " + unit + " contain each combination of themes?",
        );
  }
  if (d.openAnswers && v.task === "themes")
    return v.measure === "percent"
      ? purpose(
          "proportions",
          "What share of respondents who wrote an answer mentioned each theme?",
        )
      : purpose("amounts", "How many respondents mentioned each theme?");
  if (chart === "presence" || (v.task === "one" && v.measure === "sources"))
    return purpose(
      "amounts",
      "Which " + multiple + " contain the selected theme or themes?",
    );
  return purpose(
    "amounts",
    "How many matching passages are there in each " + source + "?",
  );
}

// Only offer units the current analysis actually calculates. A theme can occur
// alongside others; shares within an interview need not add up to 100%.
export function chartUnitOptions(d, v) {
  if (
    d.kind === "table" &&
    v.task === "one" &&
    ["category", "ordered", "multiple"].includes(
      d.fields.find((f) => f.id === v.x)?.type,
    ) &&
    v.chart !== "excerpts" &&
    v.chart !== "stack"
  )
    return {
      key: "measure",
      choices: [
        ["count", "Counts"],
        ["percent", "Percentages"],
      ],
      selected: v.measure || "count",
    };
  if (d.kind === "text" && d.openAnswers && v.task === "themes")
    return {
      key: "measure",
      choices: [
        ["sources", "Counts"],
        ["percent", "Percentages"],
      ],
      selected: v.measure || "sources",
    };
  if (
    d.kind === "text" &&
    !d.openAnswers &&
    d.textPurpose !== "documents" &&
    v.task === "patterns" &&
    v.patternMode === "sources" &&
    !v.groupBy
  )
    return {
      key: "sourceMeasure",
      choices: [
        ["count", "Number of matching passages"],
        ["percent", "Percentage of its passages"],
        ["themeShare", "Share of each theme’s passages"],
      ],
      selected: v.sourceMeasure || "count",
    };
  return null;
}
