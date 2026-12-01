import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { selectSurveyQuestions } from "./exploration-helpers.js";

const btn = (root, name) => root.getByRole("button", { name, exact: true });

test("a student can download one chart from a stack and keep the original comparison intact", async ({
  page,
}) => {
  await page.goto("/");
  const file = page.waitForEvent("filechooser");
  await btn(page, "Upload Qualtrics export").click();
  await (
    await file
  ).setFiles({
    name: "Facilities.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      [
        "StartDate,EndDate,Q1,Q2,Q3",
        "Start Date,End Date,Good lighting,Clear signage,Site",
        "2026,2026,Agree,Agree,East",
        "2026,2026,Disagree,Agree,East",
        "2026,2026,Agree,Disagree,West",
        "2026,2026,Agree,Agree,West",
      ].join("\n"),
    ),
  });
  await selectSurveyQuestions(page);
  await page
    .getByLabel("What would you like to find out?")
    .selectOption("survey-profile");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Good lighting").check();
  await dialog.getByLabel("Clear signage").check();
  await btn(dialog, "Preview overlay").click();
  await page.getByLabel("Compare by group").selectOption({ label: "Site" });
  await btn(page, "Fine-tune this figure").click();
  const original = page.locator("#graphic0 > svg");
  await expect(original.locator("[data-profile-panel]")).toHaveCount(2);
  const height = Number(await original.getAttribute("height"));
  const oldColour = await original
    .locator('[data-profile-panel="West"] [data-line-symbol]')
    .first()
    .getAttribute("fill");
  await page.getByLabel("Image format").selectOption("svg");
  await btn(page, "Download figure").click();
  const chooser = page.getByRole("dialog", {
    name: "Choose visuals to download",
  });
  await expect(chooser.getByRole("checkbox")).toHaveCount(2);
  await expect(btn(chooser, "Download selection")).toBeDisabled();
  await btn(chooser, "Select all").click();
  await expect(chooser.locator(":checked")).toHaveCount(2);
  await btn(chooser, "Clear selection").click();
  await expect(chooser.locator(":checked")).toHaveCount(0);
  await btn(chooser, "Close").click();
  await expect(original.locator("[data-profile-panel]")).toHaveCount(2);
  for (const format of ["svg", "png"]) {
    await page.getByLabel("Image format").selectOption(format);
    await btn(page, "Download figure").click();
    // Clicking the thumbnail selects the actual visual, independently of chart drill-down.
    await chooser
      .locator("label")
      .filter({ hasText: "West" })
      .locator("svg")
      .click({ force: true });
    await expect(chooser.getByRole("checkbox", { name: "West" })).toBeChecked();
    const download = page.waitForEvent("download");
    await btn(chooser, "Download selection").click();
    const bytes = await readFile(await (await download).path());
    if (format === "svg") {
      const file = bytes.toString();
      const svg = await page.evaluate((xml) => {
        const node = new DOMParser().parseFromString(
          xml,
          "image/svg+xml",
        ).documentElement;
        return {
          height: Number(node.getAttribute("height")),
          panels: [...node.querySelectorAll("[data-profile-panel]")].map((e) =>
            e.getAttribute("data-profile-panel"),
          ),
          colour: node
            .querySelector("[data-profile-panel] [data-line-symbol]")
            .getAttribute("fill"),
        };
      }, file);
      expect(svg.panels).toEqual(["West"]);
      expect(svg.height).toBeLessThan(height);
      expect(svg.colour).toBe(oldColour);
      expect(file).toContain("Good lighting");
      expect(file).toContain("Clear signage");
      expect(file).toContain("100% (2 of 2)");
      expect(file).toContain("Showing 1 of 2 visuals");
    } else {
      expect(bytes.subarray(1, 4).toString()).toBe("PNG");
      expect(bytes.readUInt32BE(20)).toBeLessThan(height * 2);
    }
  }
  await expect(original.locator("[data-profile-panel]")).toHaveCount(2);
});
