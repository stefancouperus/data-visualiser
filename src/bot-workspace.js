// Canonicalise app nouns for intent detection only. The original question,
// field names, code labels and quotations are still used for matching data.
export function figureLanguage(text) {
  return text.replace(
    /\b(?:(?:data |chart )?visuali[sz]ations?|visuals?|(?:chart |figure )?previews?|plots?|graphs?|charts?|views?)\b/gi,
    (word) => (/s$/i.test(word) ? "figures" : "figure"),
  );
}

// “Views” may also mean opinions expressed in an interview.
export function referencesFigure(text) {
  return /\b(?:charts?|figures?|plots?|graphs?|visuals?|visuali[sz]ations?|axis|axes|legend|previews?)\b|\b(?:this|that|current|selected|left|right|both) views?\b/i.test(
    text,
  );
}

// Only app-owned controls are shared. Avoid source names, record values,
// passage content and the free text on student-created buttons.
const controlActions = new Set(
  (
    "upload paste-transcript open restore deviceOpen continue-goal choose-survey-fields suggest-survey-fields " +
    "start-survey-visuals variables openanswers applyselection " +
    "finish-survey-figure finish-interview-figure survey-back-previews interview-back-previews " +
    "change-interview-themes charttype compare answers passages sharedpassages botpatterns " +
    "editfigure figurestyle savevisual studio-export downloadfigure previewexport copyfig " +
    "download settings wordreport worklog codedword loadvisual " +
    "iv-jump iv-add iv-method iv-change-strategy iv-inclusion iv-manual iv-enterbook iv-book iv-editbook iv-categories iv-sample iv-reviewbook " +
    "iv-auto iv-review iv-resume iv-second-look iv-done iv-finish"
  ).split(/\s+/),
);

export function workspaceControls(root) {
  const names = new Set();
  for (const button of root?.querySelectorAll("button[data-act]:enabled") ||
    []) {
    if (
      !controlActions.has(button.dataset.act) ||
      button.closest("#data-bot, [hidden]")
    )
      continue;
    let label =
      button.getAttribute("aria-label") ||
      button.querySelector("strong")?.textContent;
    if (!label) {
      const wording = button.cloneNode(true);
      for (const extra of wording.querySelectorAll(
        "svg, [aria-hidden=true], small",
      ))
        extra.remove();
      label = wording.textContent;
    }
    if (label?.trim()) names.add(label.trim());
  }
  return [...names];
}

export function visualFocus(question) {
  const q = figureLanguage(question);
  const left = /\bleft(?:-hand)? (?:figure|panel)\b|\bon the left\b/i.test(q);
  const right = /\bright(?:-hand)? (?:figure|panel)\b|\bon the right\b/i.test(
    q,
  );
  if (
    (left && right) ||
    /\b(?:both|two|compare these|contrast these) (?:figures|panels)\b/i.test(q)
  )
    return "both";
  if (left || right) return left ? "left" : "right";
}

// Limit an immediate chart change to unambiguous references to the figure
// on screen. A request involving other data still goes through field matching.
export function currentChartChoice(question, choices) {
  const command = question
    .trim()
    .replace(/[!?.]+$/, "")
    .match(
      /^(?:(?:could|can|would) you\s+)?(?:please\s+)?(?:show|display|redraw|change|switch|turn|convert|make)\s+(?:me\s+)?(?:it|(?:this|that|my|our|the(?: current| selected)?|this current|this selected)\s+(?:(?:left|right)(?:-hand)?\s+)?(?:visual(?:i[sz]ation)?|(?:chart )?preview|chart|view|graph|figure|plot))\s+(?:as|into|to)\s+(?:an?\s+)?(.+)$/i,
    );
  if (!command) return;
  const normal = (s) =>
    s
      .toLowerCase()
      .replace(/[-\s]+/g, " ")
      .trim();
  const aliases = {
    table: ["table"],
    grid: ["heat map"],
    stack: ["stacked bars", "stacked bar chart"],
    bars: ["bars", "bar graph"],
    dots: ["dots"],
    line: ["line graph"],
    scatter: ["scatter plot"],
    box: ["boxplot"],
  };
  const match = choices.find(([id, name]) =>
    [name, ...(aliases[id] || [])].some(
      (term) => normal(term) === normal(command[1]),
    ),
  );
  return match?.[0];
}

export function workspaceHelp(question, controls) {
  const q = figureLanguage(question).toLowerCase();
  const has = (name) => controls.includes(name);
  const lookup =
    /^(?:what (?:does|is)|how (?:do i|can i)|where (?:do i|can i|is))\b/.test(
      q,
    );
  if (
    lookup &&
    /\b(?:save|saving|saved)\b/.test(q) &&
    /\b(?:download|downloading|export|exporting)\b/.test(q) &&
    /\b(?:difference|differ|different|compare|versus|vs)\b/.test(q)
  ) {
    if (
      has("Save visual") ||
      has("Download figure") ||
      has("Download project with data")
    )
      return "Save visual keeps an editable copy in this project. Download figure creates a PNG or SVG image. To reopen the whole project on another device, use Save and export and choose Download project with data.";
  }
  if (!/\b(?:how|where|can i|could i|do i|help me)\b/.test(q)) return;
  if (/\b(?:interviews?|transcripts?|transcriptions?)\b/.test(q)) {
    if (/\bpast(?:e|ing)\b/.test(q))
      return "For a new project, choose Paste a transcript under Interview data on Home. To add another interview, open Step 1 of your interview project and choose Paste a transcript. Give it a unique name, paste one interview with each speaker’s turn on a new line, then choose Add transcript.";
    if (/\bshare\b/.test(q) && /\b(?:project|classmate|team|partner|colleague|someone|group members?)\b/.test(q))
      return "Choose Save coding project or Download project with data. Share the ZIP with your group. On Home, expand Open a saved project below Other file types, select Choose project file and open the ZIP. Each person edits their own copy. For a readable Word copy, choose Download coded interviews (.docx) in Step 3.";
  }
  if (
    has("Change strategy") &&
    /\b(?:change|switch|different|another|go back)\b/.test(q) &&
    /\b(?:strateg(?:y|ies)|inductive|deductive|codebook method)\b/.test(q)
  )
    return "In Step 2, choose Change strategy and select inductive or deductive. Your approved labels and passage coding stay in place. If you have an unfinished draft, you can return to it before starting a new one.";
  if (
    has("Download figure") &&
    /\b(?:download|export)\b/.test(q) &&
    /\b(?:one|some|selected|individual|single|which)\b/.test(q) &&
    /\b(?:panels?|figures?|subgroups?)\b/.test(q)
  )
    return "Choose Download figure. If the figure contains several separate plots, select the thumbnails you want and choose Download selection. Your editable figure keeps every plot.";
  if (
    /^(?:how (?:can|do|could|would) (?:i|we)|where (?:can|do|could|would) (?:i|we))\b/.test(
      q,
    )
  ) {
    if (
      /\b(?:read|open|check|see|find|trace)\b/.test(q) &&
      /\b(?:behind|underlying|evidence)\b/.test(q)
    ) {
      if (has("Read and code passages"))
        return "Choose Read and code passages to inspect the text behind the current visual. In Fine-tune, open Check the evidence first.";
      if (has("Read underlying responses"))
        return "Choose Read underlying responses to inspect the survey records behind the current visual. In Fine-tune, open Check the evidence first.";
    }
    if (
      (has("Extract labels from a codebook (deductive)") ||
        has("Data bot extracts labels from an uploaded codebook") ||
        has("Change strategy")) &&
      /\b(?:upload|import|extract)\b/.test(q) &&
      /\bcode ?book\b/.test(q)
    )
      return "In step 2, choose Extract labels from a codebook (deductive). If another strategy is selected, choose Change strategy first. Choose Data bot extracts labels from an uploaded codebook, check the categories and labels, then choose Use these labels. In step 3 you can apply them manually or ask the bot to suggest matches.";
    if (
      (has("Develop labels from passages (inductive)") ||
        has("Data bot suggests labels") ||
        has("Change strategy")) &&
      /\b(?:inductive|develop|generate|suggest|discover)\b/.test(q) &&
      /\b(?:labels?|themes?|codes?)\b/.test(q)
    )
      return "In step 2, choose Develop labels from passages (inductive). If another strategy is selected, choose Change strategy first. You can enter labels manually or choose Data bot suggests labels. Select which interviews and passages it should read, then review the proposed labels. Approval adds them to the shared codebook. Choose Apply your labels in step 3 to start coding.";
    if (
      has("Manage labels") &&
      /\b(?:rename|edit)\b/.test(q) &&
      /\b(?:labels?|codes?)\b/.test(q)
    )
      return "In Code interviews, choose Manage labels to edit the shared project codebook. Edit visual changes only the wording on a figure.";
  }
  if (!has("Edit visual") && !has("Fine-tune this figure")) return;
  const editing =
    /\b(?:edit|change|remove|delete|hide|rename|shorten|rewrite|replace|adjust)\b/.test(
      q,
    );
  if (!editing) return;
  const preview = has("Edit visual")
    ? ""
    : "Choose Fine-tune this figure first. ";
  if (
    /\b(?:title|heading|caption|annotation|footnotes?|notes?|explanation|comment|axis|legend)\b/.test(
      q,
    ) ||
    (/\blabels?\b/.test(q) && /\b(?:figure|display|axis|legend)\b/.test(q))
  )
    return (
      preview +
      "Open Edit visual to change the wording on the figure. You can clear a generated explanation or note. Check the live preview, then choose Apply to visual. Editing a display label keeps its link to the original data."
    );
  if (
    /\b(?:colou?rs?|palette|point symbols?|line types?|line patterns?)\b/.test(
      q,
    )
  )
    return (
      preview +
      "Open Style and colours to choose a style and palette. On a line chart, Lines and points lets you change line type and point symbol. Choose Apply style to keep your changes."
    );
}

// A student may shorten a category or question on the figure. Only send edits
// to categories in this selection; previous edits on other views stay local.
export function displayedAliases(presentation) {
  const aliases = [];
  for (const { key, title, keys } of presentation.dimensions || []) {
    for (const original of keys) {
      const shown = presentation.named(key, original);
      if (shown !== original)
        aliases.push({ dimension: title, displayed: shown, original });
      if (aliases.length === 50) return aliases;
    }
  }
  return aliases;
}

// A student clicking a “What is …?” hint and one asking the same question
// in chat should receive the same project-specific definition.
export function requestedTerm(question) {
  const match = figureLanguage(question)
    .toLowerCase()
    .trim()
    .match(
      /^what (?:is|are|(?:do|does) (?:you mean by )?|do you mean by)\s*(?:(?:a|an|the|these|this|my) )?["'“‘]?(sub[- ]?groups?|groups?|filters?|percentages?|percent|themes?|codes?|passages?)["'”’]?(?: mean)?(?: here| in (?:this|my|our|the) (?:figure|project|data|survey|interviews?))?[?!. ]*$/,
    );
  if (!match) return;
  if (match[1].includes("group")) return "group";
  if (match[1].startsWith("filter")) return "filter";
  if (match[1].startsWith("percent")) return "percent";
  return "theme";
}
