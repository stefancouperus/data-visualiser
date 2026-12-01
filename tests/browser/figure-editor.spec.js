import { expect, test } from "@playwright/test";
import { makeTable, corpus } from "../../src/import.js";
import { fresh } from "../../src/project.js";
import { readFile } from "node:fs/promises";

async function openView(page, dataset, view) {
  const project = {
    ...fresh(),
    active: dataset.id,
    datasets: [dataset],
    confirmed: [dataset.id],
    views: [view, structuredClone(view)],
  };
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page
    .getByRole("button", { name: "Open a saved project", exact: true })
    .click();
  await (
    await chooser
  ).setFiles({
    name: "figure.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
}

const button = (page, name) => page.getByRole("button", { name, exact: true });

test("an overlay's automatic notes can be removed or rewritten in a saved figure and partial SVG", async ({
  page,
}) => {
  const dataset = makeTable(
    [
      ["Travel", "Cost", "Site"],
      ["Agree", "Disagree", "East"],
      ["Agree", "Agree", "West"],
      ["Disagree", "Agree", "East"],
      ["Disagree", "Disagree", "West"],
    ],
    "Travel survey",
  );
  await openView(page, dataset, {
    task: "patterns",
    chart: "profile",
    patternMode: "separate",
    groupBy: "c2",
    items: ["c0", "c1"],
    measure: "percent",
  });
  const plot = page.locator("#graphic0 > svg");
  await button(page, "Fine-tune this figure").click();
  await button(page, "Edit visual").click();
  const dialog = page.getByRole("dialog");
  const cue = dialog.getByLabel("Explanation above the plot", { exact: true });
  await expect(cue).toHaveValue(/Compare the heights/);
  const preview = dialog
    .getByRole("region", { name: "Live figure preview" })
    .locator("svg");
  await button(dialog, "Remove Explanation above the plot").click();
  const axis = dialog.getByLabel("Vertical axis label");
  await expect(axis).toHaveValue("Percentage answering (%)");
  await axis.fill("Share of students (%)");
  await expect(
    preview.getByText("Share of students (%)", { exact: true }),
  ).toHaveCount(2);
  await dialog
    .getByLabel("Note below the figure", { exact: true })
    .fill("From our travel survey.");
  await dialog.getByLabel("Unit shown below the visual").fill("");
  await dialog.getByText("Panel and export notes").click();
  await dialog
    .getByLabel("Answer totals · West", { exact: true })
    .fill("Two western responses.");
  await dialog
    .getByLabel("Note when exporting selected panels", { exact: true })
    .fill("");
  await expect(preview).toContainText("Two western responses.");
  await expect(preview).not.toContainText("Compare the heights");
  await button(dialog, "Apply to visual").click();
  await button(page, "Save visual").click();
  await dialog.getByLabel("Visual name").fill("Concise overlay");
  await button(dialog, "Save to project").click();
  await button(page, "Save and export").click();
  await button(page, "Open visual").click();
  await expect(plot).toContainText("From our travel survey.");
  await expect(plot).not.toContainText("Compare the heights");
  await page.getByLabel("Image format").selectOption("svg");
  await button(page, "Download figure").click();
  await dialog.getByRole("checkbox", { name: "West", exact: true }).check();
  const wait = page.waitForEvent("download");
  await button(dialog, "Download selection").click();
  const svg = await readFile(await (await wait).path(), "utf8");
  expect(svg).toContain("Two western responses.");
  expect(svg).toContain("From our travel survey.");
  expect(svg).toContain(">Share of students (%)<");
  expect(svg).not.toContain("(%) (%)");
  expect(svg).not.toMatch(/Showing 1 of 2 visuals|Compare the heights/);
  expect(svg).toContain('data-den="2"');
  await button(page, "Edit visual").click();
  await button(dialog, "Restore original text and order").click();
  await expect(cue).toHaveValue(/Compare the heights/);
  await button(dialog, "Apply to visual").click();
  await expect(plot).toContainText("Compare the heights");
});

test("survey wording survives navigation and Undo but never describes a different selected question or group", async ({
  page,
}) => {
  const d = makeTable(
    [
      ["Preferred route", "Campus", "Teaching day"],
      ["Walk", "North", "Monday"],
      ["Cycle", "South", "Friday"],
    ],
    "Travel choices",
  );
  d.surveyWorkspace = {
    stage: "visual",
    fields: d.fields.map((f) => f.id),
    draftFields: d.fields.map((f) => f.id),
  };
  await openView(page, d, {
    task: "group",
    chart: "grid",
    x: "c0",
    y: "c1",
    measure: "count",
  });
  const studio = page.locator('[data-act="finish-survey-figure"]');
  const chart = page.locator("#graphic0 svg");
  await studio.click();
  await button(page, "Edit visual").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Figure title").fill("Preferred routes by campus");
  await dialog
    .getByLabel("Caption or annotation")
    .fill("In this sample the northern campus walked.");
  await button(dialog, "Apply to visual").click();
  await button(page, "Save visual").click();
  await dialog.getByLabel("Visual name").fill("Campus comparison");
  await button(dialog, "Save to project").click();
  await button(page, "Back to previews").click();
  await expect(chart).toContainText(
    "In this sample the northern campus walked.",
  );
  await page.locator('[data-key="y"]').selectOption("c2");
  await expect(chart).toContainText("Teaching day");
  await expect(chart).not.toContainText("Preferred routes by campus");
  await expect(chart).not.toContainText(
    "In this sample the northern campus walked.",
  );
  await button(page, "Undo view change").click();
  await expect(chart).toContainText("Preferred routes by campus");
  await expect(chart).toContainText(
    "In this sample the northern campus walked.",
  );
  await page.locator('[data-key="x"]').selectOption("c2");
  await expect(chart).toContainText("Teaching day");
  await expect(chart).not.toContainText("Preferred routes by campus");
  await button(page, "Save and export").click();
  await button(page, "Open visual").click();
  await expect(chart).toContainText("Preferred routes by campus");
  await expect(chart).toContainText(
    "In this sample the northern campus walked.",
  );
});

test("a figure can be renamed, reordered, saved and exported while the heatmap still opens the original records", async ({
  page,
}) => {
  const d = makeTable(
    [
      ["Journey", "Campus"],
      ["Bike", "West"],
      ["Bike", "West"],
      ["Walk", "East"],
      ["Walk", "West"],
    ],
    "Journey",
  );
  await openView(page, d, {
    task: "group",
    chart: "grid",
    x: "c0",
    y: "c1",
    measure: "count",
  });
  const chart = page.locator("#graphic0 svg");
  await page.locator('[data-act="finish-survey-figure"]').click();
  await button(page, "Edit visual").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Figure title").fill("Daily travel");
  await dialog
    .getByLabel("Caption or annotation")
    .fill("Responses from our pilot.");
  await dialog.getByText("Edit labels and order").click();
  const labels = dialog.getByRole("group", { name: "Category labels" });
  await labels.getByLabel("Choose a label").selectOption("Walk");
  await labels.getByLabel("Display this label as").fill("On foot");
  await labels.getByRole("button", { name: "Move up" }).click();
  const groups = dialog.getByRole("group", { name: "Group or series names" });
  await groups.getByLabel("Choose a label").selectOption("West");
  await groups.getByLabel("Display this label as").fill("West campus");
  await button(page, "Apply to visual").click();
  await expect(chart).toHaveAttribute("aria-label", "Daily travel");
  await expect(chart).toContainText("Responses from our pilot.");
  await expect(chart.locator('[data-source="West"]').first()).toHaveAttribute(
    "data-code",
    "Walk",
  );
  await chart
    .getByRole("button", {
      name: "Read evidence: West campus · On foot · 1",
      exact: true,
    })
    .click();
  await expect(dialog).toContainText("Walk");
  await expect(dialog).toContainText("West");
  await button(page, "Close").click();
  await button(page, "Save visual").click();
  await dialog.getByLabel("Visual name").fill("Edited commuting figure");
  await dialog.getByLabel("Also download").check();
  const download = page.waitForEvent("download");
  await button(page, "Save to project").click();
  const chunks = [];
  for await (const c of await (await download).createReadStream())
    chunks.push(c);
  const svg = Buffer.concat(chunks).toString();
  expect(svg).toContain("Daily travel");
  expect(svg).toContain("On foot");
  expect(svg).toContain("West campus");
  expect(svg).toContain("Responses from our pilot.");
  await button(page, "Style and colours").click();
  await dialog.locator('[name="figure-style"][value="report"]').check();
  await dialog.getByLabel("Colour palette").selectOption("coast");
  await button(dialog, "Apply style").click();
  await expect(chart).toHaveAttribute("data-style", "report");
  await expect(button(page, "Style and colours")).toHaveAccessibleDescription(
    "Outlined bars · Ocean blues",
  );
  await page.getByLabel("Image format").selectOption("svg");
  const exported = page.waitForEvent("download");
  await button(page, "Download figure").click();
  const exportedFile = await exported;
  expect(exportedFile.suggestedFilename()).toMatch(/\.svg$/);
  const parts = [];
  for await (const c of await exportedFile.createReadStream()) parts.push(c);
  const studioSvg = Buffer.concat(parts).toString();
  expect(studioSvg).toContain('data-style="report"');
  expect(studioSvg).toContain("West campus");
  expect(studioSvg).toContain("On foot");
  await button(page, "Back to previews").click();
  await expect(button(page, "Style and colours")).toHaveCount(0);
  await page.locator('[data-act="finish-survey-figure"]').click();
  await expect(chart).toContainText("West campus");
  await expect(chart).toHaveAttribute("data-style", "report");
  await button(page, "Edit visual").click();
  await button(page, "Restore original text and order").click();
  await button(page, "Apply to visual").click();
  await expect(chart).not.toContainText("On foot");
  await button(page, "Save and export").click();
  await button(page, "Open visual").click();
  await expect(chart).toContainText("On foot");
  await expect(chart.locator('[data-source="West"]').first()).toHaveAttribute(
    "data-code",
    "Walk",
  );
});

test("line series can change order and axes can be named without moving observations along the scale", async ({
  page,
}) => {
  const d = makeTable(
    [
      ["Hour", "Value", "Route"],
      ["2", "6", "Blue"],
      ["1", "3", "Blue"],
      ["2", "4", "Red"],
      ["1", "2", "Red"],
    ],
    "Counts",
  );
  await openView(page, d, {
    task: "two",
    chart: "line",
    x: "c0",
    y: "c1",
    z: "c2",
  });
  await page.locator('[data-act="finish-survey-figure"]').click();
  const chart = page.locator("#graphic0 svg");
  const before = await chart
    .locator("path[fill=none][stroke-width]")
    .evaluateAll((paths) => paths.map((p) => p.getAttribute("d")));
  expect(before).toHaveLength(2);
  await button(page, "Edit visual").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Horizontal axis label").fill("Hours since noon");
  await dialog.getByLabel("Vertical axis label").fill("Trips");
  await dialog.getByText("Edit labels and order").click();
  const series = dialog.getByRole("group", { name: "Lines and legend" });
  await series.getByLabel("Choose a label").selectOption("Red");
  await series.getByLabel("Display this label as").fill("Express");
  await button(dialog, "Move up").click();
  await button(page, "Apply to visual").click();
  await expect(chart).toContainText("Hours since noon");
  await expect(chart).toContainText("Trips");
  await expect(chart).toContainText("Express");
  const after = await chart
    .locator("path[fill=none][stroke-width]")
    .evaluateAll((paths) => paths.map((p) => p.getAttribute("d")));
  expect(after).toEqual([...before].reverse());
});

test("reordered interview pattern rows still open the passages selected by their original themes", async ({
  page,
}) => {
  const d = corpus(
    "Walks",
    [
      {
        id: "p1",
        source: "R1",
        text: "I enjoy walking.",
        codes: ["Enjoyment"],
        reviewed: true,
      },
      {
        id: "p2",
        source: "R2",
        text: "The pavement is narrow.",
        codes: ["Access"],
        reviewed: true,
      },
    ],
    ["R1", "R2"],
  );
  d.coding = {
    mode: "deductive",
    book: ["Enjoyment", "Access"].map((label) => ({
      label,
      definition: label,
    })),
  };
  d.interviews = {
    method: "book",
    source: "R1",
    done: ["R1", "R2"],
    established: true,
    finished: true,
  };
  await openView(page, d, {
    task: "patterns",
    chart: "bars",
    items: ["Enjoyment", "Access"],
    patternMode: "passages",
  });
  await button(page, "Fine-tune this figure").click();
  await button(page, "Edit visual").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Edit labels and order").click();
  const labels = dialog.getByRole("group", { name: "Category labels" });
  await labels.getByLabel("Choose a label").selectOption("Access");
  await labels.getByLabel("Display this label as").fill("Accessibility");
  await button(labels, "Move up").click();
  await button(page, "Apply to visual").click();
  await expect(
    page.locator("#graphic0 [data-pattern-row]").first(),
  ).toHaveAttribute("data-pattern-row", "1");
  await page
    .getByRole("button", { name: "Read evidence: Accessibility", exact: true })
    .click();
  await expect(dialog).toContainText("The pavement is narrow.");
  await expect(dialog).not.toContainText("I enjoy walking.");
});

test("the movable editor previews text and ordering without committing a cancelled draft", async ({
  page,
}) => {
  const d = makeTable([["Travel"], ["Walk"], ["Cycle"], ["Walk"]], "Commuting");
  await openView(page, d, {
    task: "one",
    chart: "bars",
    x: "c0",
    measure: "count",
  });
  await page.locator('[data-act="finish-survey-figure"]').click();
  const actual = page.locator("#graphic0 svg");
  const originalTitle = await actual.getAttribute("aria-label");
  await button(page, "Edit visual").click();
  const panel = page.getByRole("dialog", { name: "Edit visual" });
  const preview = panel
    .getByRole("region", { name: "Live figure preview" })
    .locator("svg");
  const mover = button(panel, "Move editor");
  await expect(mover).toBeFocused();
  await panel.getByLabel("Figure title").fill("Which journeys recur?");
  await panel
    .getByLabel("Caption or annotation")
    .fill("Three people responded.");
  await expect(preview).toHaveAttribute("aria-label", "Which journeys recur?");
  await expect(preview).toContainText("Three people responded.");
  await panel.getByText("Edit labels and order").click();
  const labels = panel.getByRole("group", { name: "Category labels" });
  await labels.getByLabel("Choose a label").selectOption("Walk");
  await labels.getByLabel("Display this label as").fill("On foot");
  await button(labels, "Move down").click();
  await expect(preview).toContainText(/Cycle.*On foot/);
  const handle = await mover.boundingBox();
  const x = handle.x + handle.width / 2,
    y = handle.y + handle.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 180, y + 60, { steps: 5 });
  await page.mouse.up();
  const dragged = await mover.boundingBox();
  expect(dragged.x).toBeLessThan(handle.x - 120);
  await mover.press("ArrowRight");
  expect((await mover.boundingBox()).x).toBeGreaterThan(dragged.x + 10);
  await expect(actual).toHaveAttribute("aria-label", originalTitle);
  await mover.press("Escape");
  await expect(panel).not.toBeVisible();
  await expect(actual).toHaveAttribute("aria-label", originalTitle);
  await expect(actual).not.toContainText("On foot");
  await button(page, "Edit visual").click();
  await panel.getByLabel("Figure title").fill("Committed");
  await expect(preview).toHaveAttribute("aria-label", "Committed");
  await button(panel, "Apply to visual").click();
  await expect(actual).toHaveAttribute("aria-label", "Committed");
  await button(page, "Undo view change").click();
  await expect(actual).toHaveAttribute("aria-label", originalTitle);
});

test("on a phone the chart and editing controls stay visible when the editor changes sides", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 700 });
  const d = makeTable([["Activity"], ["Dance"], ["Hike"]], "Leisure");
  await openView(page, d, {
    task: "one",
    chart: "dots",
    x: "c0",
    measure: "count",
  });
  await page.locator('[data-act="finish-survey-figure"]').click();
  await button(page, "Edit visual").click();
  const panel = page.getByRole("dialog"),
    controls = panel.locator("form");
  const preview = panel.getByRole("region", { name: "Live figure preview" });
  let position = await preview.boundingBox();
  expect(position.width).toBeGreaterThan(300);
  expect(position.height).toBeGreaterThan(240);
  expect(position.y + position.height).toBeLessThan(
    (await controls.boundingBox()).y + 1,
  );
  await button(panel, "Move editor").click();
  position = await preview.boundingBox();
  const moved = await controls.boundingBox();
  expect(moved.y + moved.height).toBeLessThan(position.y + 1);
  await panel.getByLabel("Figure title").fill("Trying a title");
  await expect(preview.locator("svg")).toHaveAttribute(
    "aria-label",
    "Trying a title",
  );
  await button(panel, "Cancel").click();
  await expect(page.locator("#graphic0 svg")).not.toHaveAttribute(
    "aria-label",
    "Trying a title",
  );
});

test("long answer labels stay on one line beside their bars and survive a download", async ({
  page,
}) => {
  const name =
    "I prefer to consider several possible answers before I decide which I agree with most";
  const d = makeTable(
    [["Opinion"], [name], ["Other"], [name]],
    "Student survey",
  );
  await openView(page, d, {
    task: "one",
    chart: "bars",
    x: "c0",
    measure: "count",
  });
  await page.locator('[data-act="finish-survey-figure"]').click();
  const chart = page.locator("#graphic0 > svg");
  const label = chart.getByText(name, { exact: true });
  await expect(label).toBeVisible();
  expect(
    await label.evaluate((el) => {
      const box = el.getBBox();
      return [...el.ownerSVGElement.querySelectorAll(".bar-mark")].some(
        (mark) => {
          const bar = mark.getBBox();
          return (
            Math.abs(bar.y + bar.height / 2 - box.y - box.height / 2) < 8 &&
            box.x + box.width < bar.x
          );
        },
      );
    }),
  ).toBe(true);
  await page.locator("#studio-format-0").selectOption("svg");
  const file = page.waitForEvent("download");
  await button(page, "Download figure").click();
  const xml = await readFile(await (await file).path(), "utf8");
  expect(xml).toContain(">" + name + "</text>");
  await button(page, "Edit visual").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Edit labels and order").click();
  const labels = dialog.getByRole("group", { name: "Category labels" });
  await labels.getByLabel("Choose a label").selectOption(name);
  await labels
    .getByLabel("Display this label as")
    .fill("Consider several answers");
  await button(dialog, "Apply to visual").click();
  await expect(
    chart.getByText("Consider several answers", { exact: true }),
  ).toBeVisible();
});
