import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { selectSurveyQuestions } from "./exploration-helpers.js";

test("rating axes stay whole through previews and export, while measured decimals and medians remain visible", async ({
  page,
}) => {
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.goto("/");
  const file = page.waitForEvent("filechooser");
  await button("Upload Qualtrics export").click();
  await (
    await file
  ).setFiles({
    name: "ratings.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      [
        "StartDate,EndDate,Q1,Q2",
        "Start Date,End Date,Rating from one to five,Journey distance",
        "2026,2026,1,1.1",
        "2026,2026,2,1.2",
        "2026,2026,3,1.3",
        "2026,2026,4,1.4",
        "2026,2026,5,1.5",
        "2026,2026,5,1.6",
      ].join("\n"),
    ),
  });
  await button("Confirm and explore").click();
  await selectSurveyQuestions(page);
  const panel = page.locator('[data-panel="0"]');
  const key = (name) => panel.locator('[data-key="' + name + '"]');
  const preview = (name) =>
    panel.locator('[data-chart="' + name + '"]').click();
  const svg = panel.locator("#graphic0 svg");
  const horizontal =
    "g[transform^='translate(0,']:has(> path.domain) > g.tick > text";
  const vertical =
    "g[transform]:not([transform^='translate(0,']):has(> path.domain) > g.tick > text";
  const scores = ["1", "2", "3", "4", "5"];
  await key("x").selectOption("c2");
  for (const type of ["hist", "cumulative", "box"]) {
    await preview(type);
    await expect(svg.locator(horizontal)).toHaveText(scores);
  }
  await expect(svg.locator(".box-plot-mark title")).toContainText("median 3.5");
  await key("task").selectOption("two");
  await key("x").selectOption("c2");
  await key("y").selectOption("c3");
  await preview("scatter");
  await expect(svg.locator(horizontal)).toHaveText(scores);
  expect(await svg.locator(vertical).allTextContents()).toContain("1.2");
  await button("Save and export").click();
  await page.getByLabel("Image format").selectOption("svg");
  const download = page.waitForEvent("download");
  await button("Download figure").click();
  const contents = await readFile(await (await download).path(), "utf8");
  const exported = await page.evaluate(
    ({ contents, horizontal }) => {
      const doc = new DOMParser().parseFromString(contents, "image/svg+xml");
      return Array.from(doc.querySelectorAll(horizontal), (t) => t.textContent);
    },
    { contents, horizontal },
  );
  expect(exported).toEqual(scores);
});
