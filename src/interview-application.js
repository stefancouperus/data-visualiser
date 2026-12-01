import { esc } from "./chart.js";
import { codingSelection } from "./coding-passages.js";
import { transcriptRows } from "./interview-manual.js";
import { labelAppearance } from "./label-appearance.js";
import { transcriptIndex } from "./transcript-index.js";
import { button } from "./ui.js";

export function interviewApplication(
  d,
  state,
  { shared, reviewPanel, storageStatus, activity },
) {
  const { source, draft, done } = state;
  const passages = d.passages.filter((p) => p.source === source);
  const index = transcriptIndex(passages);
  const included = codingSelection(index.originals);
  const visible = passages.filter((p) =>
    included.has(index.positions.get(p.id).original.id),
  );
  const selected = visible.find((p) => p.id === state.passage) || visible[0];
  const checked = new Set(done);
  const checkedCount = d.sources.filter((name) => checked.has(name)).length;
  const reviewSources = new Set(
    draft && !draft.sample ? draft.sources || [draft.source] : [],
  );
  const readyForReview = draft && !activity && draft.next >= draft.total;
  const needsReview = new Set();
  if (readyForReview && !draft.sample) {
    const ids = new Set(
      [...draft.matches, ...(draft.unresolved || [])].map((match) => match.id),
    );
    for (const p of d.passages) if (ids.has(p.id)) needsReview.add(p.source);
  }
  const list = d.sources
    .map((name, i) => {
      let status = checked.has(name) ? "✓ Checked" : "To check";
      if (reviewSources.has(name)) {
        if (needsReview.has(name)) status = "Review suggested coding";
        else if (readyForReview) status = "No new suggestions";
        else status = activity ? "Coding in progress" : "Coding paused";
      }
      const hint = needsReview.has(name) ? ' class="iv-review-label"' : "";
      return button(
        "iv-source",
        "<span>" +
          esc(name) +
          "</span><small" +
          hint +
          ">" +
          status +
          "</small>",
        "iv-source",
        `data-index="${i}" aria-pressed="${name === source}" aria-controls="iv-active-transcript"`,
      );
    })
    .join("");
  const partial = d.excerptSources?.includes(source);
  const actions = [
    button(
      "iv-manual",
      "Code manually",
      "",
      shared && selected ? "" : "disabled",
    ),
    button(
      "iv-auto",
      "Code with the bot",
      "",
      shared && !draft ? "" : "disabled",
    ),
    shared
      ? button(
          "iv-second-look",
          "Check for missed labels",
          "plain",
          draft ? "disabled" : "",
        )
      : "",
  ].join("");
  const toCodebook = (title) =>
    button("iv-jump", title, "plain", 'data-target="iv-step-codebook"');
  const markChecked = checked.has(source)
    ? "<p>✓ You have checked this interview.</p>"
    : button(
        "iv-done",
        "Mark this interview as checked",
        "",
        draft || !shared ? "disabled" : "",
      );
  return `<section class="iv-stage iv-application-workspace" id="iv-step-apply" aria-labelledby="iv-application">
    <h2 id="iv-application" tabindex="-1">3. Apply your labels</h2>
    ${!shared ? "<p>Read the transcripts here. To start coding, " + toCodebook("approve your codebook in step 2") + ".</p>" : ""}
    ${shared && d.coding?.bookDraft ? "<p>Your approved codebook is in use. " + toCodebook("Review the revised codebook") + " to use its new labels.</p>" : ""}
    ${reviewPanel}
    <div class="iv-grid iv-reading-grid">
      <aside class="iv-side" aria-labelledby="iv-sources-heading"><h3 id="iv-sources-heading">Interviews</h3>
        <div class="iv-source-list" role="group" aria-labelledby="iv-sources-heading">${list}</div>
        <small data-iv-storage role="status">${esc(storageStatus || "Your coding is saved in this browser.")}</small>
        <div class="iv-file-actions">${button("download", "Save coding project", "plain")} ${button("codedword", "Download coded interviews (.docx)", "plain")}</div>
      </aside>
      <section id="iv-active-transcript" class="iv-paper" aria-labelledby="iv-source-heading"><header>
        <small>${partial ? "Imported passages" : "Transcript"}</small>
        <h2 id="iv-source-heading">${esc(source)}</h2>
        <p>${included.size} of ${index.originals.length} passages included for coding. ${button("iv-inclusion", "Choose passages for coding", "plain", draft ? "disabled" : "")}</p>
        ${partial ? "<p><small>Only the passages in this export are available for coding and comparison.</small></p>" : ""}
        <p>${selected ? (shared ? "Select a passage or highlight a quotation to code it manually. The bot can check one or more interviews." : "You can choose which passages to include before coding.") : "Choose passages for coding to see them here."}</p>
        <div class="iv-manual-tools">${actions}</div></header>
        <div class="iv-text">${transcriptRows(visible, selected, labelAppearance(d), index.numbers, shared)}</div>
        ${markChecked}
      </section>
    </div>
    <div class="iv-progress"><div><strong>${checkedCount} of ${d.sources.length} interviews checked</strong><progress value="${checkedCount}" max="${d.sources.length || 1}" aria-label="Interviews checked"></progress></div>
      ${button("iv-finish", "Coding complete · explore themes", "primary", checkedCount && checkedCount === d.sources.length && !draft ? "" : "disabled")}</div>
  </section>`;
}
