import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { fresh } from "../../src/project.js";
import { corpus } from "../../src/import.js";
import { newView } from "../../src/analysis.js";
import { backupContents } from "./backup-helpers.js";

const button = (scope, name) =>
  scope.getByRole("button", { name, exact: true });
const passages = [
  ["a0", "Klei", "Onderzoeker: Wat vond u van de prijs?", ["Kosten"]],
  ["a1", "Klei", "De kaart werd duur, vooral in de zomer.", []],
  ["a2", "Klei", "De wachttijd liep op.", ["Wachttijd"]],
  ["a3", "Klei", "De tweede rit was ook duur.", ["Kosten"]],
  ["b1", "Zand", "De veerpont was snel.", []],
  ["c1", "Veen", "De wachtrij was lang.", ["Wachttijd"]],
  ["d1", "Krijt", "Een duur ticket zonder locatie.", ["Kosten"]],
];
function project() {
  const d = corpus(
    "Vervoersgesprekken",
    passages.map(([id, source, text, codes]) => ({
      id,
      source,
      text,
      codes,
      reviewed: true,
      codingIncluded: id !== "a0",
    })),
    ["Klei", "Zand", "Veen", "Krijt"],
  );
  d.passages.push({
    id: "quote",
    source: "Klei",
    parent: "a1",
    start: 14,
    text: "duur",
    codes: ["Kosten"],
    reviewed: true,
  });
  d.coding = {
    mode: "deductive",
    book: ["Kosten", "Wachttijd"].map((label) => ({
      label,
      definition: label,
    })),
  };
  d.interviews = {
    source: "Klei",
    method: "book",
    established: true,
    done: [...d.sources],
    finished: true,
  };
  d.metadata = {
    Klei: { Halte: "Pier" },
    Zand: { Halte: "Pier" },
    Veen: { Halte: "Brug" },
  };
  const view = { ...newView(d), task: "one", chart: "bars", x: "Kosten" };
  return {
    ...fresh(),
    active: d.id,
    datasets: [d],
    confirmed: [d.id],
    views: [view, { ...view }],
  };
}
async function open(page, p = project()) {
  await page.goto("/");
  const pick = page.waitForEvent("filechooser");
  await button(page, "Open a saved project").click();
  await (
    await pick
  ).setFiles({
    name: "veerpont.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(p)),
  });
}
const cell = (figure, theme, comparison) =>
  figure.locator(
    `[data-pattern-row][data-theme="${theme}"][data-comparison="${comparison}"]`,
  );

test("editing an interview figure removes its reading cue and sample note while evidence retains its original counts", async ({
  page,
}) => {
  await open(page);
  await button(page, "Compare themes").click();
  for (const name of ["Kosten", "Wachttijd"])
    await page.getByRole("checkbox", { name, exact: true }).check();
  await button(page, "Fine-tune this figure").click();
  const plot = page.locator("#graphic0 svg");
  await button(page, "Edit visual").click();
  const dialog = page.getByRole("dialog");
  const intro = dialog.getByLabel("Explanation above the plot", {
    exact: true,
  });
  await expect(intro).toHaveValue(/original passages/);
  await intro.fill("Themes across the four interviews.");
  await button(dialog, "Remove Note below the figure").click();
  await dialog.getByLabel("Figure title").fill("");
  await button(dialog, "Apply to visual").click();
  await expect(plot).toContainText("Themes across the four interviews.");
  await expect(plot).not.toContainText("Longer interviews");
  await expect(
    plot.getByText(await plot.getAttribute("aria-label"), { exact: true }),
  ).toHaveCount(0);
  await cell(plot, "Kosten", "Klei").click();
  await expect(dialog).toContainText("2 of 3 original passages");
  await expect(dialog.locator("td mark")).toHaveText("duur");
});

test("legacy interview comparisons reopen as individual figures and preserve the second figure in a backup", async ({
  page,
}) => {
  const p = project();
  const [left, right] = p.views;
  left.title = "Fares by interview";
  right.title = "Waiting in interviews";
  right.x = "Wachttijd";
  p.figurePanels = "both";
  p.comparisonStarted = true;
  p.saved = [
    {
      name: "Transport evidence",
      note: "Compare waiting and fares",
      dataset: p.active,
      linked: false,
      views: structuredClone(p.views),
    },
  ];
  await open(page, p);
  const plot = page.locator("#graphic0");
  await expect(plot).toContainText(left.title);
  await expect(button(page, "Edit visual")).toBeVisible();
  await expect(page.locator("#graphic1")).toHaveCount(0);
  for (const [side, title] of [left.title, right.title].entries()) {
    await button(page, "Save and export").click();
    await expect(
      page.getByText("Compare waiting and fares", { exact: true }),
    ).toBeVisible();
    await page
      .locator(`[data-act="loadcompfigure"][data-side="${side}"]`)
      .click();
    await expect(plot).toContainText(title);
    await expect(button(page, "Compare two views")).toHaveCount(0);
  }
  await button(page, "Save and export").click();
  const ready = page.waitForEvent("download");
  await button(page, "Download project with data").click();
  const saved = backupContents(await readFile(await (await ready).path()));
  expect(saved.saved[0].views.map((v) => v.title)).toEqual([
    left.title,
    right.title,
  ]);
  expect(
    saved.savedVisuals.filter((s) => s.view.title === right.title),
  ).toHaveLength(1);
});

test("labels in separate answers of the same interview count for interview overlap only", async ({
  page,
}) => {
  await open(page);
  await button(page, "Compare themes").click();
  for (const label of ["Kosten", "Wachttijd"])
    await page.getByRole("checkbox", { name: label, exact: true }).check();
  const mode = page.locator('select[data-key="patternMode"]');
  const gallery = page.getByRole("group", { name: "Chart previews" });
  const cross = page.locator(
    '#graphic0 [data-map-theme="Kosten"][data-map-column="Wachttijd"]',
  );
  const dialog = page.getByRole("dialog");
  await mode.selectOption("passages");
  await gallery.locator('[data-chart="overlap"]').click();
  await expect(cross).toHaveAttribute("aria-label", /0 of 6 passages/);
  await cross.click();
  await expect(dialog).toContainText("No matching coded passages");
  await button(dialog, "Close").click();
  await mode.selectOption("interviews");
  await gallery.locator('[data-chart="overlap"]').click();
  await expect(cross).toHaveAttribute("aria-label", /1 of 4 interviews/);
  await cross.click();
  await expect(dialog).toContainText("De kaart werd duur");
  await expect(dialog).toContainText("De wachttijd liep op.");
  await expect(dialog).not.toContainText("De wachtrij was lang.");
  await expect(dialog).not.toContainText("Onderzoeker:");
});

test("overlap and transcript-order previews link to their original answers throughout fine-tuning", async ({
  page,
}) => {
  const p = project();
  const d = p.datasets[0];
  d.passages.find((answer) => answer.id === "a1").codes = ["Wachttijd"];
  // The excluded interviewer turn and a coded quotation in a1 must not count as extra answers.
  d.passages.find((answer) => answer.id === "a0").codes.push("Wachttijd");
  await open(page, p);
  const nav = page.getByRole("navigation", { name: "Workflow" });
  await expect(button(nav, "Compare")).toHaveCount(0);
  await expect(button(page, "Compare two views")).toHaveCount(0);
  await button(page, "Compare themes").click();
  await page.getByRole("checkbox", { name: "Wachttijd", exact: true }).check();
  await page.getByRole("checkbox", { name: "Kosten", exact: true }).check();

  await page.locator('select[data-key="patternMode"]').selectOption("passages");
  const gallery = page.getByRole("group", { name: "Chart previews" });
  const chart = page.locator("#graphic0");
  const mapCell = (theme, column) =>
    chart.locator(
      `[data-pattern-row][data-map-theme="${theme}"][data-map-column="${column}"]`,
    );
  const dialog = page.getByRole("dialog");
  await button(gallery, "Label overlap map").click();
  await expect(mapCell("Kosten", "Kosten")).toHaveAttribute(
    "aria-label",
    /3 of 6 passages/,
  );
  await expect(mapCell("Kosten", "Wachttijd")).toHaveAttribute(
    "aria-label",
    /1 of 6 passages/,
  );
  await mapCell("Kosten", "Wachttijd").focus();
  await mapCell("Kosten", "Wachttijd").press("Enter");
  await expect(dialog).toContainText("De kaart werd duur, vooral in de zomer.");
  await expect(dialog).not.toContainText("De tweede rit was ook duur.");
  await expect(dialog).not.toContainText("Onderzoeker:");
  await button(dialog, "Close").click();

  await button(page, "Fine-tune this figure").click();
  await expect(button(page, "Edit visual")).toBeVisible();
  await expect(button(page, "Compare two views")).toHaveCount(0);
  await expect(page.locator("#graphic1")).toHaveCount(0);
  await mapCell("Kosten", "Wachttijd").click();
  await expect(dialog).toContainText("De kaart werd duur, vooral in de zomer.");
  await button(dialog, "Close").click();
  await page.goBack();
  await expect(button(gallery, "Label overlap map")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.goForward();
  await expect(button(page, "Edit visual")).toBeVisible();
  await button(page, "Back to previews").click();

  await page.locator("[data-interview-focus]").selectOption("Klei");
  await button(gallery, "Labels through an interview").click();
  await expect(mapCell("Wachttijd", "2")).toHaveAttribute(
    "aria-label",
    /1 of 1 passages/,
  );
  await mapCell("Wachttijd", "2").click();
  await expect(dialog).toContainText("De wachttijd liep op.");
  await expect(dialog).not.toContainText("De kaart werd duur");
  await expect(dialog).not.toContainText("De wachtrij was lang.");
  await button(dialog, "Open passage 3 in Klei").click();
  await expect(page.locator(".iv-passage.iv-selected")).toContainText(
    "De wachttijd liep op.",
  );
});

test("coding a highlight from a figure sends only that quotation under its parent's confirmed category", async ({
  page,
}) => {
  const p = project();
  const d = p.datasets[0];
  const original = d.passages.find((r) => r.id === "a1");
  original.codes = ["Kosten"];
  d.coding.book = [
    { label: "Kosten", category: "Prijs", definition: "Reiskosten." },
    {
      label: "Zomertoeslag",
      category: "Prijs",
      definition: "Een seizoensgebonden verhoging.",
    },
    { label: "Wachttijd", category: "Tijd", definition: "Wachten." },
  ];
  d.coding.questionLinks = [
    { question: "Wat vond u van de prijs?", category: "Prijs" },
  ];
  const selection = "vooral in de zomer";
  await page.addInitScript(() => sessionStorage.setItem("dv-session", "test"));
  const calls = [];
  await page.route("**/ask", (route) => {
    const { context } = route.request().postDataJSON();
    calls.push(context);
    return route.fulfill({
      json: {
        answer: JSON.stringify({
          suggestions: [
            {
              id: context.passages[0].id,
              code: "Zomertoeslag",
              quote: selection,
            },
          ],
        }),
      },
    });
  });
  await open(page, p);
  await page.locator('[data-act="passages"]').first().click();
  await page.locator('[data-passage-text="a1"]').evaluate((el, words) => {
    const range = document.createRange();
    const start = el.textContent.indexOf(words);
    range.setStart(el.firstChild, start);
    range.setEnd(el.firstChild, start + words.length);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  }, selection);
  await button(page, "Use highlighted words as a passage").click();
  await page.getByText("Code with the Data bot", { exact: true }).click();
  await button(page, "Suggest codes for selected passages").click();
  await expect(page.locator("[name=iv-example]:checked")).toHaveCount(1);
  await expect(page.locator("#iv-use-questions")).toBeChecked();
  await page.locator("#iv-use-questions").uncheck();
  expect(calls).toHaveLength(0);
  await button(page, "Send to bot for coding").click();
  await page
    .locator(".iv-review")
    .getByRole("button", { name: "Review suggested coding" })
    .click();
  expect(calls).toHaveLength(1);
  expect(calls[0].guide.confirmedCategory).toBe("Prijs");
  expect(calls[0].guide.vocabulary.map((e) => e.label)).toEqual([
    "Kosten",
    "Zomertoeslag",
  ]);
  expect(calls[0].passages.map((answer) => answer.text)).toEqual([selection]);
  expect(calls[0].passages[0].precedingQuestion).toBeUndefined();
  expect(JSON.stringify(calls[0])).not.toContain(original.text);
  await expect(page.locator(".iv-match q")).toHaveText(selection);
  await button(page, "Apply reviewed coding").click();
  const download = page.waitForEvent("download");
  await button(page, "Save coding project").click();
  const chunks = [];
  for await (const chunk of await (await download).createReadStream())
    chunks.push(chunk);
  const saved = backupContents(Buffer.concat(chunks)).datasets[0].passages;
  expect(
    saved
      .filter((r) => r.codes.includes("Zomertoeslag"))
      .map((r) => [r.parent, r.text]),
  ).toEqual([["a1", selection]]);
});

test("one interview shows recurring themes and opens a jointly coded original passage", async ({
  page,
}) => {
  const p = project(),
    d = p.datasets[0];
  d.passages.find((x) => x.id === "a1").codes = ["Wachttijd"];
  d.passages.find((x) => x.id === "a0").codes.push("Wachttijd");
  d.passages.find((x) => x.id === "a3").reviewed = false;
  p.views[0] = {
    ...p.views[0],
    task: "patterns",
    patternMode: "sources",
    items: ["Kosten", "Wachttijd"],
    filter: "source",
    value: "Klei",
    groupBy: "",
    sourceMeasure: "themeShare",
    chart: "stack",
  };
  await page.route("**/ask", (r) => r.abort());
  await page.route("https://tutor.example.test/session", (r) =>
    r.fulfill({ json: { token: "local-test" } }),
  );
  await open(page, p);
  await button(page, "Spot patterns").click();
  const bot = page.locator("#data-bot");
  await bot.locator("#course").fill("test");
  await button(bot, "Unlock the bot").click();
  const reply = bot.locator(".msg-assistant").last();
  await expect(reply).toContainText(
    "“Kosten” and “Wachttijd” were each coded in 2 of 3 included original passages",
  );
  await expect(reply).toContainText("coded together in 1 of 3");
  await expect(reply).toContainText(
    "1 of 3 included original passages still need a recorded review",
  );
  await expect(
    page.locator('#graphic0 [data-theme-view="stack"]'),
  ).toBeVisible();
  await button(bot, "Make this chart").click();
  await button(bot, "Close").click();
  await expect(
    page.locator('#graphic0 [data-theme-view="bars"]'),
  ).toBeVisible();
  await expect(
    cell(page.locator("#graphic0"), "Kosten", "Klei"),
  ).toHaveAttribute("aria-description", "2 of 3 passages");
  await button(page, "Read shared passages").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Choose two themes")).toHaveValue("0");
  await expect(dialog.locator("tbody tr")).toHaveCount(1);
  await expect(dialog).toContainText("De kaart werd duur");
  await expect(dialog.locator("mark")).toHaveText("duur");
  await button(dialog, "Open passage 2 in Klei").click();
  await expect(page.locator(".iv-passage.iv-selected")).toContainText(
    "De kaart werd duur",
  );
});

test("split turns stay one chart cell contribution and link directly to the supporting sections", async ({
  page,
}) => {
  const p = project(),
    d = p.datasets[0];
  const first = d.passages.find((r) => r.id === "a1"),
    second = d.passages.find((r) => r.id === "a2");
  Object.assign(first, { turnId: first.id, turnSection: 0 });
  Object.assign(second, { turnId: first.id, turnSection: 1 });
  p.views[0] = {
    ...p.views[0],
    task: "patterns",
    patternMode: "sources",
    items: ["Kosten", "Wachttijd"],
    filter: "source",
    value: "Klei",
    chart: "grid",
  };
  await open(page, p);
  const figure = page.locator("#graphic0");
  await expect(cell(figure, "Wachttijd", "Klei")).toHaveAttribute(
    "aria-description",
    "1 of 2 passages",
  );
  await cell(figure, "Wachttijd", "Klei").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("tbody tr")).toHaveCount(1);
  await expect(dialog).toContainText(first.text);
  await expect(dialog).toContainText(second.text);
  await button(dialog, "Open passage 3 in Klei").click();
  await expect(page.locator(".iv-passage.iv-selected")).toContainText(
    second.text,
  );
});

test("opening evidence on a filtered excerpt table only offers the matching theme and text", async ({
  page,
}) => {
  const p = project();
  p.views[0] = {
    ...p.views[0],
    task: "one",
    chart: "excerpts",
    x: "Kosten",
    query: "rit",
  };
  await open(page, p);
  await page.locator('[data-act="passages"]').first().click();
  const list = page.locator("#passlist");
  await expect(list.locator(".excerpt")).toHaveCount(1);
  await expect(list).toContainText("De tweede rit was ook duur.");
});

test("theme figures follow covered interviews and original passages through to the exact transcript and export", async ({
  page,
}) => {
  await open(page);
  await button(page, "Compare themes").click();
  await page.getByRole("checkbox", { name: "Kosten", exact: true }).check();
  await page.getByRole("checkbox", { name: "Wachttijd", exact: true }).check();
  const figure = page.locator("#graphic0");
  await expect(
    figure.locator('[data-theme-view="grid"] [data-pattern-row]'),
  ).toHaveCount(8);
  await cell(figure, "Kosten", "Klei").focus();
  await cell(figure, "Kosten", "Klei").press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("2 of 3 original passages");
  await expect(dialog.locator("td mark")).toHaveText("duur");
  await expect(dialog).not.toContainText("Onderzoeker");
  await button(dialog, "Open passage 2 in Klei").click();
  await expect(page.locator(".iv-passage.iv-selected")).toContainText(
    "De kaart werd duur",
  );
  await button(page, "Explore themes").click();
  await page.getByLabel("Compare by group").selectOption({ label: "Halte" });
  await cell(figure, "Kosten", "Pier").click();
  await expect(dialog).toContainText("1 of 2 interviews contained this theme");
  await expect(dialog).toContainText("2 matching passages from 1 interview");
  await expect(dialog).not.toContainText("zonder locatie");
  await button(dialog, "Close").click();
  await page.getByLabel("Show for each group").selectOption("passages");
  await cell(figure, "Kosten", "Pier").click();
  await expect(dialog).toContainText("2 of 4 original passages");
  await button(dialog, "Close").click();
  await cell(figure, "Kosten", "Brug").click();
  await expect(dialog).toContainText("0 of 1 original passages");
  await expect(dialog).toContainText("No matching coded passages");
  await button(dialog, "Close").click();
  await button(page, "Dot plot").click();
  await expect(
    figure.locator('[data-theme-view="dots"] [data-pattern-row]'),
  ).toHaveCount(4);
  await button(page, "Save and export").click();
  await page.getByLabel("Image format").selectOption("svg");
  const ready = page.waitForEvent("download");
  await button(page, "Download figure").click();
  const chooser = page.getByRole("dialog", {
    name: "Choose visuals to download",
  });
  await expect(button(chooser, "Download selection")).toBeDisabled();
  await chooser.getByRole("checkbox", { name: "Wachttijd" }).check();
  await button(chooser, "Download selection").click();
  const svg = await readFile(await (await ready).path(), "utf8");
  expect(svg).toContain("Wachttijd");
  expect(svg).not.toContain('data-theme-heading="Kosten"');
  expect(svg).toContain("Showing 1 of 2 visuals");
  expect(svg).toContain("Pier");
  expect(svg).not.toContain("De kaart werd");
});

test("the bot spots verified individual and group patterns and draws the suggested view on acceptance", async ({
  page,
}) => {
  let requests = 0;
  await page.route("**/ask", (route) => {
    requests++;
    return route.abort();
  });
  await page.route("https://tutor.example.test/session", (route) =>
    route.fulfill({ json: { token: "local-test" } }),
  );
  await open(page);
  await button(page, "Compare themes").click();
  await page.getByRole("checkbox", { name: "Wachttijd", exact: true }).check();
  await button(page, "Spot patterns").click();
  const bot = page.locator("#data-bot");
  await bot.locator("#course").fill("test");
  await button(bot, "Unlock the bot").click();
  const reply = bot.locator(".msg-assistant").last();
  await expect(reply).toContainText("Kosten");
  await expect(reply).toContainText(/2 of 3 included passages/);
  await expect(reply).toContainText(/longer interviews/i);
  await expect(
    page.locator('#graphic0 [data-theme-view="grid"]'),
  ).toBeVisible();
  await button(bot, "Make this chart").click();
  await expect(
    page.locator('#graphic0 [data-theme-view="table"]'),
  ).toBeVisible();
  const ask = async (request) => {
    await bot.locator("#question").fill(request);
    await button(bot, "Send").click();
  };
  await ask("Compare Kosten and Wachttijd by Halte");
  await expect(page.getByLabel("Compare by group")).toHaveValue("Halte");
  await ask("What stands out?");
  await expect(reply).toContainText(/fewer than five interviews/);
  await expect(reply).toContainText("Pier");
  await expect(reply).not.toContainText("Een duur ticket zonder locatie");
  await button(bot, "Make this chart").click();
  await expect(
    page.locator('#graphic0 [data-theme-view="table"]'),
  ).toBeVisible();
  expect(requests).toBe(0);
});

test("the contribution view draws one bar per theme and follows the selected segment to its original passages", async ({
  page,
}) => {
  await open(page);
  await button(page, "Compare themes").click();
  await page.getByRole("checkbox", { name: "Wachttijd", exact: true }).check();
  await page.getByLabel("Show for each interview").selectOption("themeShare");
  const figure = page.locator("#graphic0");
  await expect(figure.locator('[data-theme-view="stack"]')).toBeVisible();
  await cell(figure, "Kosten", "Klei").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(
    "2 of the 3 original passages coded with this theme",
  );
  await button(dialog, "Close").click();
  await page.getByLabel("Compare by group").selectOption({ label: "Halte" });
  await expect(figure.locator('[data-theme-view="stack"]')).toBeVisible();
  await cell(figure, "Wachttijd", "Brug").click();
  await expect(dialog).toContainText(
    "1 of the 2 original passages coded with this theme across the displayed groups",
  );
  await expect(dialog).toContainText("De wachtrij was lang.");
  await expect(dialog).not.toContainText("De wachttijd liep op.");
});

test("every matching passage can be opened even in an interview with over two hundred matches", async ({
  page,
}) => {
  const p = project();
  p.datasets[0].passages = Array.from({ length: 201 }, (_, i) => ({
    id: "part-" + i,
    source: "Klei",
    text: "Originele passage " + (i + 1) + ".",
    codes: ["Kosten"],
    codingIncluded: true,
    reviewed: true,
  }));
  await open(page, p);
  await button(page, "Compare themes").click();
  await cell(page.locator("#graphic0"), "Kosten", "Klei").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("201 matching passages from 1 interview");
  await expect(dialog.locator("tbody tr")).toHaveCount(25);
  for (let i = 0; i < 8; i++) await button(dialog, "Next passages").click();
  await expect(dialog.locator("tbody tr")).toHaveCount(1);
  await expect(button(dialog, "Next passages")).toBeDisabled();
  await button(dialog, "Open passage 201 in Klei").click();
  await expect(page.locator(".iv-passage.iv-selected")).toContainText(
    "Originele passage 201.",
  );
});

test("conversational and model proposals switch the denominator only when the student accepts", async ({
  page,
}) => {
  let requests = 0;
  const suggestion = {
    action: "suggest",
    task: "patterns",
    patternMode: "sources",
    chart: "stack",
    explanation: "See the contribution of each group to each theme.",
  };
  await page.route("**/ask", (route) => {
    requests++;
    return route.fulfill({ json: { answer: JSON.stringify(suggestion) } });
  });
  await page.route("https://tutor.example.test/session", (route) =>
    route.fulfill({ json: { token: "local-test" } }),
  );
  await open(page);
  await button(page, "Compare themes").click();
  await page.getByRole("checkbox", { name: "Wachttijd", exact: true }).check();
  await button(page, "Spot patterns").click();
  const bot = page.locator("#data-bot");
  await bot.locator("#course").fill("test");
  await button(bot, "Unlock the bot").click();
  const ask = async (text) => {
    await bot.locator("#question").fill(text);
    await button(bot, "Send").click();
  };
  await ask("Who contributed each theme’s passages?");
  await expect(bot.locator(".msg-assistant").last()).toContainText("came from");
  await expect(page.getByLabel("Show for each interview")).toHaveValue("count");
  await button(bot, "Make this chart").click();
  await expect(page.getByLabel("Show for each interview")).toHaveValue(
    "themeShare",
  );
  await expect(
    page.locator('#graphic0 [data-theme-view="stack"]'),
  ).toBeVisible();
  expect(requests).toBe(0);

  await page.getByLabel("Compare by group").selectOption({ label: "Halte" });
  await page.getByLabel("Show for each group").selectOption("interviews");
  await ask("Can you suggest another way to see my material?");
  await expect(bot.locator(".msg-assistant").last()).toContainText(
    "contribution of each group",
  );
  await expect(page.getByLabel("Show for each group")).toHaveValue(
    "interviews",
  );
  await button(bot, "Make this chart").click();
  await expect(page.getByLabel("Show for each group")).toHaveValue(
    "themeShare",
  );
  await expect(
    page.locator('#graphic0 [data-theme-view="stack"]'),
  ).toBeVisible();
  expect(requests).toBe(1);
  await ask(
    "What percentage of each theme’s passages came from each interview?",
  );
  await expect(bot.locator(".msg-assistant").last()).toContainText("came from");
  await button(bot, "Make this chart").click();
  await expect(page.getByLabel("Compare by group")).toHaveValue("");
  await expect(page.getByLabel("Show for each interview")).toHaveValue(
    "themeShare",
  );
  expect(requests).toBe(1);
});

test("long interview and theme names stay inside the grid and every cell has keyboard-accessible evidence", async ({
  page,
}) => {
  const p = project();
  const sources = Array.from({ length: 17 }, (_, i) =>
    i % 2 ? "W".repeat(37) + i : "界".repeat(29) + i,
  );
  const codes = ["M".repeat(39), "Diensten & toegankelijkheid"];
  const d = corpus(
    "Publieke diensten",
    sources.map((source, i) => ({
      id: "p-" + i,
      source,
      codes: [codes[i % 2]],
      reviewed: true,
      text: "Antwoord " + i,
    })),
    sources,
  );
  d.interviews = {
    ...p.datasets[0].interviews,
    source: sources[0],
    done: sources,
  };
  d.coding = {
    mode: "inductive",
    book: codes.map((label) => ({ label, definition: label })),
  };
  p.datasets = [d];
  p.active = d.id;
  p.confirmed = [d.id];
  const v = {
    ...newView(d),
    task: "one",
    chart: "bars",
    x: codes[0],
    style: "presentation",
  };
  p.views = [v, { ...v }];
  await open(page, p);
  await button(page, "Compare themes").click();
  for (const name of codes)
    await page.getByRole("checkbox", { name, exact: true }).check();
  const figure = page.locator('#graphic0 [data-theme-view="grid"]');
  const cells = figure.locator("[data-pattern-row]");
  await expect(cells).toHaveCount(sources.length * codes.length);
  // Every heading remains a single complete visible SVG label.
  for (const name of [...sources, ...codes])
    await expect(figure.getByText(name, { exact: true }).first()).toBeVisible();
  expect(
    await figure.evaluate((layer) => {
      const problems = [];
      for (const group of layer.querySelectorAll("[data-comparison-heading]")) {
        const column = [...layer.querySelectorAll("[data-pattern-row]")]
          .find(
            (cell) =>
              group.dataset.comparisonHeading === cell.dataset.comparison,
          )
          .querySelector("rect")
          .getBBox();
        for (const label of group.querySelectorAll("text")) {
          const box = label.getBBox();
          if (
            box.x < column.x - 1 ||
            box.x + box.width > column.x + column.width + 1
          )
            problems.push(label.textContent);
        }
      }
      for (const row of layer.querySelectorAll("[data-theme-heading]")) {
        const column = row.querySelector("rect").getBBox();
        for (const label of row.querySelectorAll(":scope > text")) {
          const box = label.getBBox();
          if (box.x + box.width > column.x + 1)
            problems.push(label.textContent);
        }
      }
      return problems;
    }),
  ).toEqual([]);
  const last = cells.last();
  await last.focus();
  await expect(last).toBeFocused();
  await last.press("Space");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("dialog")).toContainText(
    await last.getAttribute("data-theme"),
  );
});

for (const action of ["draw", "restyleChart"]) {
  test(
    "asking for a dot plot recommendation keeps the grouped contribution chart until acceptance with model action " +
      action,
    async ({ page }) => {
      const request =
        "Please recommend a dot plot of my selected themes. Keep the groups and the share of each theme’s passages as they are.";
      const received = [];
      await page.route("**/ask", (route) => {
        received.push(route.request().postDataJSON().question);
        const response = {
          action,
          chart: "dots",
          ...(action === "draw" && {
            task: "patterns",
            patternMode: "sources",
            items: ["Kosten", "Wachttijd"],
            groupBy: "Halte",
          }),
          explanation:
            "A dot plot makes the two groups’ shares easy to compare.",
        };
        return route.fulfill({ json: { answer: JSON.stringify(response) } });
      });
      await page.route("https://tutor.example.test/session", (route) =>
        route.fulfill({ json: { token: "local-test" } }),
      );
      await open(page);
      await button(page, "Compare themes").click();
      for (const name of ["Kosten", "Wachttijd"]) {
        await page.getByRole("checkbox", { name, exact: true }).check();
      }
      const group = page.getByLabel("Compare by group");
      const unit = page.getByLabel("Show for each group");
      await group.selectOption("Halte");
      await unit.selectOption("themeShare");
      const figure = page.locator("#graphic0");
      const stack = figure.locator('[data-theme-view="stack"]');
      const dots = figure.locator('[data-theme-view="dots"]');
      await expect(stack).toBeVisible();
      await button(page, "Data bot").click();
      const bot = page.locator("#data-bot");
      await bot.locator("#course").fill("test");
      await button(bot, "Unlock the bot").click();
      await bot.locator("#question").fill(request);
      await button(bot, "Send").click();
      const make = button(bot, "Make this chart");
      await expect(make).toBeVisible();
      expect(received).toEqual([request]);
      await expect(stack).toBeVisible();
      await expect(dots).toHaveCount(0);
      await expect(group).toHaveValue("Halte");
      await expect(unit).toHaveValue("themeShare");

      await make.click();
      await expect(dots).toBeVisible();
      await expect(stack).toHaveCount(0);
      await expect(group).toHaveValue("Halte");
      await expect(unit).toHaveValue("themeShare");
      await expect(dots.locator("[data-pattern-row]")).toHaveCount(4);
      await button(bot, "Close").click();
      await cell(figure, "Kosten", "Pier").click();
      await expect(page.getByRole("dialog")).toContainText(
        "2 of the 2 original passages coded with this theme across the displayed groups",
      );
      expect(received).toEqual([request]);
    },
  );
}
