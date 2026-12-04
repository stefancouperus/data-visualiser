import { chooseProjectFile } from "./backup-helpers.js";
import { test, expect } from "@playwright/test";
import { makeTable } from "../../src/import.js";
import { labelledSurvey } from "../../src/survey-labels.js";
import { newView } from "../../src/analysis.js";
import { fresh } from "../../src/project.js";

test("the overlay and its exported evidence follow the questionnaire, even for an option with no responses", async ({
  page,
}) => {
  const scale = [
    "Fully agree",
    "Agree",
    "Neutral",
    "Disagree",
    "Strongly disagree",
  ];
  const raw = makeTable(
    [
      ["Q1", "Q2"],
      ["2", "1"],
      ["1", "2"],
      ["2", "2"],
    ],
    "Park survey",
  );
  const { copy: survey } = labelledSurvey(raw, {
    SurveyElements: ["Lighting", "Planting"].map((name, i) => ({
      Element: "SQ",
      Payload: {
        QuestionID: "Q" + (i + 1),
        QuestionType: "MC",
        Selector: "SAVR",
        QuestionText: name,
        Choices: Object.fromEntries(
          scale.map((display, j) => [j + 1, { Display: display }]),
        ),
        ChoiceOrder: scale.map((_, j) => j + 1),
      },
    })),
  });
  const items = survey.fields.map((f) => f.id);
  survey.surveyWorkspace = {
    stage: "visual",
    fields: items,
    draftFields: items,
  };
  const v = {
    ...newView(survey),
    task: "patterns",
    patternMode: "separate",
    items,
    chart: "profile",
  };
  const project = {
    ...fresh(),
    active: survey.id,
    confirmed: [survey.id],
    datasets: [survey],
    views: [v, { ...v }],
  };
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.goto("/");
  const file = page.waitForEvent("filechooser");
  await chooseProjectFile(page);
  await (
    await file
  ).setFiles({
    name: "town.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  const chart = page.locator("#graphic0");
  const cells = chart.locator('[data-field-id="c0"][data-answer]');
  await expect(cells).toHaveCount(5);
  const proof = (nodes) =>
    nodes.map((el) => [
      el.getAttribute("data-answer"),
      el.getAttribute("data-count"),
      el.getAttribute("data-den"),
    ]);
  const expected = scale.map((label, i) => [
    label,
    String([1, 2, 0, 0, 0][i]),
    "3",
  ]);
  expect(await cells.evaluateAll(proof)).toEqual(expected);
  await chart.getByRole("button", { name: /Lighting · Neutral · 0%/ }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "Showing 0 of 0 matching records",
  );
  await button("Close").click();
  await button("Fine-tune this figure").click();
  await page.locator("#studio-format-0").selectOption("svg");
  const download = page.waitForEvent("download");
  await button("Download figure").click();
  const stream = await (await download).createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const exported = await page.evaluate(
    (xml) =>
      [
        ...new DOMParser()
          .parseFromString(xml, "image/svg+xml")
          .querySelectorAll('[data-field-id="c0"][data-answer]'),
      ].map((el) => [
        el.getAttribute("data-answer"),
        el.getAttribute("data-count"),
        el.getAttribute("data-den"),
      ]),
    Buffer.concat(chunks).toString(),
  );
  expect(exported).toEqual(expected);
});
