import { sharedSurveyScale } from "./survey-profile.js";
import { selectionLimit } from "./patterns.js";
import { esc } from "./chart.js";
import { get, modal } from "./ui.js";

const plot = {
  task: "patterns",
  patternMode: "separate",
  percentBase: "group",
  chart: "profile",
};

function currentItems(d, view) {
  const values =
    view.task === "patterns"
      ? view.items || []
      : view.task === "two"
        ? [view.x, view.y]
        : [view.x];
  return [...new Set(values.filter((id) => d.fields.some((f) => f.id === id)))];
}
function currentGroup(view) {
  return view.task === "patterns"
    ? view.groupBy || ""
    : view.task === "group"
      ? view.y || ""
      : "";
}
export function chooseSurveyProfile(d, view, apply) {
  const groupBy = currentGroup(view);
  const items = currentItems(d, view).filter((id) => id !== groupBy);
  const spec = { ...plot, items, groupBy };
  if (sharedSurveyScale(d, { ...view, ...spec })) return apply(spec);
  const fields = d.fields.filter(
    (f) =>
      f.id !== groupBy &&
      !f.roles?.includes("open") &&
      ["category", "number", "ordered"].includes(f.type) &&
      f.levels.length,
  );
  const choices = fields
    .map(
      (f) =>
        '<label class="tick"><input type="checkbox" name="profile-question" value="' +
        esc(f.id) +
        '" ' +
        (items.includes(f.id) ? "checked" : "") +
        ">" +
        esc(f.label) +
        "</label>",
    )
    .join("");
  modal(
    "Overlay answer distributions",
    "<p>Choose two to six questions with a shared answer scale. Each point shows the percentage who chose an answer. You can split the chart by a grouping question in Explore.</p>" +
      '<fieldset class="pick-items"><legend>Questions to overlay</legend><div class="item-list">' +
      choices +
      "</div></fieldset>",
    () => {
      const selected = [
        ...get("modalform").querySelectorAll(
          '[name="profile-question"]:checked',
        ),
      ].map((t) => t.value);
      if (selected.length < 2 || selected.length > selectionLimit)
        throw Error("Choose two to six questions.");
      const next = { ...spec, items: selected };
      if (!sharedSurveyScale(d, { ...view, ...next }))
        throw Error(
          "Choose questions with matching response options and the same combined categories. To compare questions with different scales, use Look across several questions.",
        );
      apply(next);
    },
    "Preview overlay",
  );
}

// Only handle requests for the current selection. Let the usual resolver deal
// with named questions or groups, rather than silently drawing a different one.
export function selectedProfileRequest(d, view, question) {
  const text = question
    .toLowerCase()
    .trim()
    .replace(/[?!.]+$/u, "")
    .replace(/^(?:(?:can|could|would) you\s+)?(?:please\s+)?/u, "");
  if (
    /^(?:is there|show(?: me)?|explore|check) (?:any |the )?overlap(?: (?:between|in|across) (?:the |these |selected |my )*(?:questions|groups|answers))?$/u.test(
      text,
    )
  ) {
    return {
      action: "answer",
      explanation:
        "To compare the shape of the answers, choose Overlay answer distributions. To check whether the same people gave particular answers to several questions, choose Which answers people gave together.",
    };
  }
  const match = text.match(
    /^(?:draw|make|show|plot|create)?\s*(?:me )?(?:an? |the )?(?:overlay|superimpose|overlaid)\s+(?:(?:the |my |these |selected )*(?:questions|groups|answers)(?: on one (?:chart|plot))?|(?:of )?(?:the )?answer distributions?|response profiles?)(?: (?:by|across|within|for) (?:the |each )?group[s]?)?$/u,
  );
  if (!match) return null;
  const items = currentItems(d, view),
    groupBy = currentGroup(view);
  const groups =
    /\b(?:overlay|superimpose|overlaid)\s+(?:the |my |these |selected )*groups\b/u.test(
      text,
    );
  if (groups && !groupBy)
    return {
      action: "answer",
      explanation:
        "Choose a question under Compare by group, then ask me to overlay its groups.",
    };
  const spec = {
    ...plot,
    items,
    groupBy,
    profileSeries: groups ? "groups" : "questions",
  };
  if (!sharedSurveyScale(d, { ...view, ...spec }))
    return {
      action: "answer",
      explanation:
        "Choose two to six questions with a shared answer scale and the same combined categories under Overlay answer distributions. You can compare the same respondents across different scales with Which answers people gave together.",
    };
  return { action: "draw", ...spec };
}
