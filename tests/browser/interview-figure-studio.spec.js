import { chooseProjectFile } from "./backup-helpers.js";
import { thumbnail } from "./thumbnail-helpers.js";
import { expect, test } from "@playwright/test";
import { fresh } from "../../src/project.js";
import { corpus } from "../../src/import.js";
import { newView } from "../../src/analysis.js";

const button = (scope, name) =>
  scope.getByRole("button", { name, exact: true });

function interviewProject() {
  const d = corpus(
    "Travelling",
    [
      {
        id: "p1",
        source: "T1",
        text: "The bus fare has gone up.",
        codes: ["Fare"],
        reviewed: true,
      },
      {
        id: "p2",
        source: "T1",
        text: "The stop is close to home.",
        codes: ["Access"],
        reviewed: true,
      },
      {
        id: "p3",
        source: "T2",
        text: "The train costs more now.",
        codes: ["Fare"],
        reviewed: true,
      },
    ],
    ["T1", "T2"],
  );
  d.interviews = {
    source: "T1",
    established: true,
    method: "book",
    done: [...d.sources],
    finished: true,
  };
  d.coding = {
    mode: "deductive",
    book: ["Fare", "Access"].map((label) => ({ label, definition: label })),
  };
  const view = {
    ...newView(d),
    task: "patterns",
    patternMode: "sources",
    chart: "grid",
    items: ["Fare", "Access"],
  };
  return {
    ...fresh(),
    active: d.id,
    datasets: [d],
    confirmed: [d.id],
    views: [view, structuredClone(view)],
  };
}

async function open(page, project) {
  await page.goto("/");
  const picker = page.waitForEvent("filechooser");
  await chooseProjectFile(page);
  await (
    await picker
  ).setFiles({
    name: "interviews.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
}

async function downloaded(page, name) {
  const pending = page.waitForEvent("download");
  await button(page, name).click();
  const chunks = [];
  for await (const chunk of await (await pending).createReadStream())
    chunks.push(chunk);
  return Buffer.concat(chunks);
}

test("an interview figure can change theme and interview display names, show its source passage, save, reopen and export", async ({
  page,
}) => {
  await open(page, interviewProject());
  await button(page, "Fine-tune this figure").click();
  const chart = page.locator("#graphic0 svg");
  await expect(button(page, "Compare two views")).toHaveCount(0);
  await expect(page.locator("#graphic1")).toHaveCount(0);
  await button(page, "Edit visual").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Figure title").fill("Getting to campus");
  await dialog
    .getByLabel("Caption or annotation")
    .fill("Passages included in coding review.");
  await dialog.getByText("Edit labels and order").click();
  const themes = dialog.getByRole("group", { name: "Theme names" });
  await themes.getByLabel("Choose a label").selectOption("Access");
  await themes.getByLabel("Display this label as").fill("Nearby transport");
  await button(themes, "Move up").click();
  const interviews = dialog.getByRole("group", { name: "Interview names" });
  await interviews.getByLabel("Choose a label").selectOption("T1");
  await interviews.getByLabel("Display this label as").fill("Alex");
  await button(dialog, "Apply to visual").click();
  await expect(chart).toContainText("Nearby transport");
  const cell = chart.locator('[data-theme="Access"][data-comparison="T1"]');
  await expect(cell).toHaveAccessibleName(
    /Nearby transport.*Alex|Alex.*Nearby transport/,
  );
  await cell.click();
  await expect(dialog).toContainText("The stop is close to home.");
  await expect(dialog).not.toContainText("The train costs more now.");
  await button(dialog, "Close").click();
  await button(page, "Style and colours").click();
  await dialog.locator('[name="figure-style"][value="report"]').check();
  await dialog.getByLabel("Colour palette").selectOption("coast");
  await button(dialog, "Apply style").click();
  await page.getByLabel("Image format").selectOption("svg");
  const svg = (await downloaded(page, "Download figure")).toString();
  expect(svg).toContain("Getting to campus");
  expect(svg).toContain("Nearby transport");
  expect(svg).toContain("Alex");
  expect(svg).toContain("Passages included in coding review.");
  expect(svg).toContain('data-style="report"');
  expect(svg).not.toContain("The stop is close to home.");
  await button(page, "Save visual").click();
  await dialog.getByLabel("Visual name").fill("Travel themes");
  await button(dialog, "Save to project").click();
  await button(page, "Save and export").click();
  await page.getByText("Export options", { exact: true }).click();
  await expect(page.getByLabel("Panels", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Arrangement", { exact: true })).toHaveCount(0);
  await page.getByLabel("Image format").selectOption("png");
  const png = await downloaded(page, "Download figure");
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  await button(page, "Open visual").click();
  await expect(button(page, "Edit visual")).toBeVisible();
  await expect(chart).toContainText("Getting to campus");
  await expect(chart).toContainText("Nearby transport");
  await button(page, "Back to previews").click();
  await expect(button(page, "Fine-tune this figure")).toBeVisible();
  await expect(chart).toContainText("Getting to campus");
});

test("the saved figures from an older interview comparison each open independently", async ({
  page,
}) => {
  const project = interviewProject();
  const views = project.views.map((v, i) => ({
    ...v,
    title: i ? "Recorded themes as a table" : "Recorded themes as a grid",
    chart: i ? "table" : "grid",
  }));
  project.saved = [
    {
      dataset: project.active,
      name: "Travel study",
      note: "Keep the two readings.",
      views,
      linked: true,
    },
  ];
  await open(page, project);
  for (const [i, name] of [
    "Open first figure",
    "Open second figure",
  ].entries()) {
    await button(page, "Save and export").click();
    await expect(
      page.getByText("Keep the two readings.", { exact: true }),
    ).toBeVisible();
    await button(page, name).click();
    await expect(
      page.getByRole("heading", { name: "Fine-tune your figure" }),
    ).toBeVisible();
    await expect(page.locator("#graphic0 svg")).toContainText(views[i].title);
    await expect(page.locator("#graphic1")).toHaveCount(0);
  }
});

test("edited labels on both axes of an overlap map still find the exact passage carrying both original codes", async ({
  page,
}) => {
  const project = interviewProject();
  project.datasets[0].passages[1].codes.push("Fare");
  const view = {
    ...project.views[0],
    patternMode: "passages",
    chart: "overlap",
  };
  project.views = [view, structuredClone(view)];
  await open(page, project);
  await button(page, "Fine-tune this figure").click();
  await button(page, "Edit visual").click();
  const editor = page.getByRole("dialog");
  await editor.getByLabel("Horizontal axis label").fill("Themes along the top");
  await editor.getByLabel("Vertical axis label").fill("Themes down the side");
  await editor.getByText("Edit labels and order").click();
  const names = editor.getByRole("group", { name: "Theme names" });
  await names.getByLabel("Choose a label").selectOption("Access");
  await names.getByLabel("Display this label as").fill("Nearby transport");
  await button(names, "Move up").click();
  await button(editor, "Apply to visual").click();
  const chart = page.locator("#graphic0");
  await expect(chart).toContainText("Themes along the top");
  await expect(chart).toContainText("Themes down the side");
  const diagonal = chart.locator("[data-map-theme][data-map-column]").first();
  await expect(diagonal).toHaveAttribute("data-map-theme", "Access");
  await expect(diagonal).toHaveAttribute("data-map-column", "Access");
  await expect(diagonal).toHaveAccessibleName(
    /Nearby transport · Nearby transport/,
  );
  const cross = chart.locator(
    '[data-map-theme="Fare"][data-map-column="Access"]',
  );
  await expect(cross).toHaveAccessibleName(
    /Fare · Nearby transport · 1 of 3 passages/,
  );
  await cross.click();
  const evidence = page.getByRole("dialog");
  await expect(evidence).toContainText("Fare + Nearby transport");
  await expect(evidence).toContainText("Original codebook wording · Access");
  await expect(evidence).toContainText("The stop is close to home.");
  await expect(evidence).not.toContainText("The train costs more now.");
  await button(evidence, "Close").click();
  await button(page, "Back to previews").click();
  const mapFills = await chart
    .locator("[data-map-theme] rect")
    .evaluateAll((cells) => cells.map((cell) => cell.getAttribute("fill")));
  expect((await thumbnail(page, "overlap")).fills).toEqual(mapFills);
});

test("the bot draws an overlap map from selected labels and reads its verified shared-passage count", async ({
  page,
}) => {
  const project = interviewProject();
  project.datasets[0].passages[1].codes.push("Fare");
  project.researchFocus = "How do travellers describe fares and access?";
  const calls = [];
  await page.route("**/session", (route) =>
    route.fulfill({ json: { token: "test-session" } }),
  );
  await page.route("**/ask", (route) => {
    calls.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        answer: JSON.stringify({
          action: "answer",
          readingChoices: { left: 0 },
          explanation: "Unsupported model guess",
        }),
      },
    });
  });
  await open(page, project);
  await button(page, "Data bot").click();
  const bot = page.locator("#data-bot");
  await bot.locator("#course").fill("test");
  await button(bot, "Unlock the bot").click();
  const ask = async (q) => {
    await bot.locator("#question").fill(q);
    await button(bot, "Send").click();
  };
  await ask("Draw a label overlap map");
  await expect(
    page.locator('#graphic0 [data-interview-map="overlap"]'),
  ).toBeVisible();
  const reply = bot.locator(".msg-assistant").last();
  await expect(reply).toContainText(/created/i);
  await ask("Spot patterns");
  await expect(reply).toContainText(
    /1 of the 3 included original passages carried both/,
  );
  expect(calls).toHaveLength(0);
  await ask("Explain this chart");
  await expect.poll(() => calls.length).toBe(1);
  await expect(reply).toContainText(
    /1 of the 3 included original passages carried both/,
  );
  await expect(reply).not.toContainText("Unsupported model guess");
  expect(calls[0].context.views[0].interviewMap).toBe("overlap");
  expect(JSON.stringify(calls[0].context)).not.toContain(
    "The stop is close to home.",
  );
  await ask("How many passages in T1 were coded Fare?");
  await expect(reply).toContainText(
    "In “T1”, 2 of the 2 included original passages carried “Fare”",
  );
  await ask("How many passages in T2 were coded Fare?");
  await expect(reply).toContainText(
    "In “T2”, 1 of the 1 included original passage carried “Fare”",
  );
  await ask("How many passages in a missing interview were coded Fare?");
  await expect(reply).toContainText(/Which interview should I use/);
  await expect(reply).not.toContainText(/3 of the 3/);
  await button(reply, "T1").click();
  await expect(reply).toContainText(
    "In “T1”, 2 of the 2 included original passages",
  );
  expect(calls).toHaveLength(3);
  expect(
    JSON.stringify(calls.slice(1).map((call) => call.context)),
  ).not.toContain("The stop is close to home.");
});
