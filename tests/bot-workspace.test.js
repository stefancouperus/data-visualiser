import test from "node:test";
import assert from "node:assert/strict";
import {
  currentChartChoice,
  requestedTerm,
  visualFocus,
  workspaceHelp,
} from "../src/bot-workspace.js";
import { chartReadingIntent } from "../src/chart-reading.js";
import { groupingRequest } from "../src/question-matching.js";
import { requestsCoding } from "../src/coding.js";
import { requestsMissedLabels } from "../src/interview-scope.js";
import { kinds } from "../src/analysis.js";

test("the tutor recognises figure wording, the active panel, and visible chart formats", () => {
  for (const q of [
    "Explain this visual",
    "What does this preview show?",
    "Walk me through my data visualisation",
    "Describe the right visual",
  ])
    assert.equal(chartReadingIntent(q), "explain", q);
  assert.equal(chartReadingIntent("Compare these two previews"), "compare");
  assert.equal(visualFocus("Compare these previews"), "both");
  assert.equal(chartReadingIntent("What is my visual showing me?"), "explain");
  assert.equal(
    chartReadingIntent("Could you write a short caption for my visual?"),
    "caption",
  );
  assert.equal(
    visualFocus("How does the right preview compare with the left graph?"),
    "both",
  );
  assert.equal(visualFocus("Please change the right-hand visual"), "right");
  assert.equal(
    currentChartChoice("Show this visual as a heat map", Object.entries(kinds)),
    "grid",
  );
  assert.equal(
    currentChartChoice(
      "Could you change my chart preview into a data table?",
      Object.entries(kinds),
    ),
    "table",
  );
  assert.equal(
    currentChartChoice(
      "Show my chart as a heatmap of a new question",
      Object.entries(kinds),
    ),
    undefined,
  );
  const grouping = groupingRequest(
    "Split this visual by faculty",
    [["f", "Faculty"]],
    { task: "one", x: "outcome" },
    false,
  );
  assert.equal(grouping.reuse, true);
  assert.equal(grouping.groupBy, "f");
});

test("questions about figure labels do not route to passage coding; definitions and help respect the screen", () => {
  assert.equal(
    requestsMissedLabels("Where are the missing labels on this visual?"),
    false,
  );
  assert.equal(
    requestsMissedLabels(
      "Check for missed labels in passages behind the visual",
    ),
    true,
  );
  assert.equal(requestsCoding("Suggest labels for this visual"), false);
  assert.equal(
    requestsCoding("Suggest labels for the views interviewees expressed"),
    true,
  );
  assert.equal(
    requestsCoding("Suggest labels for the selected passages"),
    true,
  );
  assert.equal(
    requestsCoding("Code the selected passages behind this visual"),
    true,
  );
  assert.match(
    workspaceHelp("Where can I see the evidence behind this graph?", [
      "Read and code passages",
    ]),
    /Read and code passages/,
  );
  assert.match(
    workspaceHelp("How can I import my codebook?", [
      "Extract labels from a codebook (deductive)",
    ]),
    /Use these labels/,
  );
  assert.match(
    workspaceHelp("How do I switch from inductive to deductive coding?", ["Change strategy"]),
    /Step 2, choose Change strategy/,
  );
  for (const [q, term] of [
    ["What does a subgroup mean in my visual?", "group"],
    ["What do you mean by a filter?", "filter"],
    ["What is a percentage?", "percent"],
    ["What are codes here?", "theme"],
    ["What do these respondents think?", undefined],
  ])
    assert.equal(requestedTerm(q), term, q);
  assert.match(
    workspaceHelp("Where can I edit the explanation on my preview?", [
      "Fine-tune this figure",
    ]),
    /Fine-tune this figure first/,
  );
  assert.match(
    workspaceHelp("How can I delete the note on my visual?", ["Edit visual"]),
    /^Open Edit visual/,
  );
  assert.equal(
    workspaceHelp("How many passages have a label?", ["Edit visual"]),
    undefined,
  );
  assert.equal(workspaceHelp("Where can I edit a note?", []), undefined);
  assert.match(
    workspaceHelp("How do I download just one of these visuals?", [
      "Download figure",
    ]),
    /thumbnails/,
  );
});
