import { test, expect } from "@playwright/test";
import { makeTable, corpus } from "../../src/import.js";
import { fresh } from "../../src/project.js";
import { newView } from "../../src/analysis.js";
import { openBackup } from "./backup-helpers.js";
import { readFile } from "node:fs/promises";

const button = (scope, name) =>
  scope.getByRole("button", { name, exact: true });
async function open(page, data, views, settings = {}) {
  const project = {
    ...fresh(),
    name: "Museum study",
    datasets: [data],
    active: data.id,
    confirmed: [data.id],
    views,
    ...settings,
  };
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await button(page, "Open a saved project").click();
  await (
    await chooser
  ).setFiles({
    name: "museum.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
}

test("exporting a survey comparison keeps the chosen panel, dimensions and format through back, forward and reload", async ({
  page,
}) => {
  const data = makeTable(
    [
      ["Travel mode", "Ticket"],
      ["Cycle", "Pass"],
      ["Walk", "Single"],
      ["Walk", "Single"],
    ],
    "Travel survey",
  );
  const base = newView(data);
  const titles = ["Modes of travel", "Ticket types"];
  const views = data.fields.map((field, i) => ({
    ...base,
    task: "one",
    chart: "bars",
    x: field.id,
    title: titles[i],
  }));
  await open(page, data, views, {
    figurePanels: "both",
    comparisonStarted: true,
  });
  await expect(page.locator("#graphic1")).toContainText(titles[1]);
  await button(page, "Save and export").click();
  await page.getByText("Export options", { exact: true }).click();
  await page.locator("#panels").selectOption("right");
  await page.getByLabel("Arrangement").selectOption("vertical");
  await page.getByLabel("Figure size").selectOption("940");
  await page.getByLabel("Image format").selectOption("svg");
  await page.goBack();
  await expect(page.locator("#graphic1")).toContainText(titles[1]);
  await page.goForward();
  await expect(page.getByLabel("Image format")).toHaveValue("svg");
  await page.reload();
  await expect(page.getByLabel("Image format")).toHaveValue("svg");
  await expect(page.locator("#panels")).toHaveValue("right");
  await expect(page.getByLabel("Arrangement")).toHaveValue("vertical");
  await expect(page.getByLabel("Figure size")).toHaveValue("940");
  const pending = page.waitForEvent("download");
  await button(page, "Download figure").click();
  const file = await pending;
  expect(file.suggestedFilename()).toMatch(/\.svg$/);
  const svg = await readFile(await file.path(), "utf8");
  expect(svg).toContain(titles[1]);
  expect(svg).not.toContain(titles[0]);
  expect(svg).toMatch(/width="940"/);
});

test("two interview figures reopen with their own titles and evidence, and the chosen export format goes with the project", async ({
  page,
  browser,
}) => {
  const data = corpus(
    "Museum visits",
    [
      {
        id: "p1",
        source: "A",
        text: "I remember the hand-painted vase.",
        codes: ["Ceramics"],
        reviewed: true,
      },
      {
        id: "p2",
        source: "B",
        text: "I remember the carved door.",
        codes: ["Woodwork"],
        reviewed: true,
      },
    ],
    ["A", "B"],
  );
  data.interviews = {
    source: "A",
    done: [...data.sources],
    established: true,
    finished: true,
  };
  data.coding = {
    mode: "deductive",
    book: ["Ceramics", "Woodwork"].map((label) => ({ label, definition: "" })),
  };
  const base = {
    ...newView(data),
    task: "patterns",
    patternMode: "sources",
    chart: "grid",
  };
  const figures = ["Ceramics", "Woodwork"].map((label) => ({
    dataset: data.id,
    name: label,
    view: { ...base, items: [label], title: label + " at the museum" },
  }));
  await open(page, data, [base, { ...base }], { savedVisuals: figures });
  await button(page, "Save and export").click();
  const row = (p, label) => p.locator(".check-item").filter({ hasText: label });
  await button(row(page, "Ceramics"), "Open visual").click();
  const graphic = page.locator("#graphic0");
  await expect(graphic).toContainText("Ceramics at the museum");
  await button(page, "Edit visual").click();
  const editor = page.getByRole("dialog");
  await editor
    .getByLabel("Figure title")
    .fill("Ceramics remembered by visitors");
  await button(editor, "Apply to visual").click();
  await expect(graphic).toContainText("Ceramics remembered by visitors");
  figures[0].view.title = "Ceramics remembered by visitors";
  await page.getByLabel("Image format").selectOption("svg");
  await button(page, "Change themes").click();
  await expect(
    page.getByRole("checkbox", { name: "Ceramics", exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: "Woodwork", exact: true }),
  ).not.toBeChecked();
  await page.goBack();
  await expect(page.getByLabel("Image format")).toHaveValue("svg");
  await button(page, "Save and export").click();
  await button(row(page, "Woodwork"), "Open visual").click();
  await graphic.locator('[data-theme="Woodwork"][data-comparison="B"]').click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("I remember the carved door.");
  await expect(dialog).not.toContainText("hand-painted");
  await button(dialog, "Close").click();
  await page.goBack();
  await expect(button(row(page, "Ceramics"), "Open visual")).toBeVisible();
  await page.goBack();
  await expect(graphic).toContainText("Ceramics remembered by visitors");
  await page.goForward();
  await expect(button(row(page, "Woodwork"), "Open visual")).toBeVisible();
  await page.goForward();
  await expect(graphic).toContainText("Woodwork at the museum");
  await button(page, "Save and export").click();
  const pending = page.waitForEvent("download");
  await button(page, "Download project with data").click();
  const bytes = await readFile(await (await pending).path());
  const reopened = await browser.newPage();
  try {
    await reopened.goto("/");
    await openBackup(reopened, bytes);
    await button(reopened, "Save and export").click();
    await expect(reopened.getByLabel("Image format")).toHaveValue("svg");
    for (const { name, view } of figures) {
      await button(row(reopened, name), "Open visual").click();
      await expect(reopened.locator("#graphic0")).toContainText(view.title);
      await expect(reopened.getByLabel("Image format")).toHaveValue("svg");
      await button(reopened, "Save and export").click();
    }
  } finally {
    await reopened.close();
  }
});

test("opening a saved visual keeps a fine-tuned working figure and returns to its latest edits without duplicating it", async ({
  page,
}) => {
  const data = makeTable(
    [
      ["Visit", "Wing"],
      ["Morning", "West"],
      ["Evening", "East"],
    ],
    "Gallery",
  );
  data.surveyWorkspace = {
    stage: "visual",
    fields: data.fields.map((field) => field.id),
  };
  const base = newView(data);
  const other = { ...base, x: data.fields[1].id, title: "Museum wings" };
  await open(page, data, [base, { ...base }], {
    savedVisuals: [{ dataset: data.id, name: "Wing map", view: other }],
  });
  await button(page, "Fine-tune this figure").click();
  async function title(value) {
    await button(page, "Edit visual").click();
    const form = page.getByRole("dialog");
    await form.getByLabel("Figure title").fill(value);
    await button(form, "Apply to visual").click();
  }
  await title("When visitors arrive");
  const graphic = page.locator("#graphic0");
  const saved = page.locator(".check-item").filter({ hasText: "Wing map" });
  await button(page, "Save and export").click();
  await button(saved, "Open visual").click();
  await expect(graphic).toContainText("Museum wings");
  await page.goBack();
  await expect(button(saved, "Open visual")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Open visual", exact: true }),
  ).toHaveCount(2);
  await page.goBack();
  await expect(graphic).toContainText("When visitors arrive");
  await title("How early visitors arrive");
  await button(page, "Save and export").click();
  await button(saved, "Open visual").click();
  await button(page, "Save and export").click();
  await expect(
    page.getByRole("button", { name: "Open visual", exact: true }),
  ).toHaveCount(2);
  await button(
    page
      .locator(".check-item")
      .filter({ hasText: "How early visitors arrive" }),
    "Open visual",
  ).click();
  await expect(graphic).toContainText("How early visitors arrive");
});
