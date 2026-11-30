import { expect, test } from "@playwright/test";
import { enterResearchGoal } from "./exploration-helpers.js";

test("short and wrapping questions keep the same square checkbox on desktop and phone", async ({
  page,
}) => {
  const longQuestion =
    "When deciding which public services to use, how often do you compare the available routes and the time it would take to reach your destination?";
  await page.goto("/");
  const picker = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Upload Qualtrics export" }).click();
  await (
    await picker
  ).setFiles({
    name: "travel.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      'StartDate,EndDate,Q1,Q2\nStart Date,End Date,Campus,"' +
        longQuestion +
        '"\n2026,2026,North,Often\n2026,2026,South,Rarely',
    ),
  });
  await page.getByRole("button", { name: "Confirm and explore" }).click();
  await enterResearchGoal(page);
  const boxes = page.locator("[data-survey-field]:visible");
  await expect(boxes).toHaveCount(2);
  for (const width of [1150, 375]) {
    await page.setViewportSize({ width, height: 810 });
    const sizes = await boxes.evaluateAll((inputs) =>
      inputs.map((input) => {
        const { width, height } = input.getBoundingClientRect();
        return [width, height];
      }),
    );
    expect(sizes[0][0]).toBeGreaterThanOrEqual(16);
    expect(sizes[0][0]).toBe(sizes[0][1]);
    expect(sizes[1]).toEqual(sizes[0]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
    ).toBe(true);
  }
  await page.getByText(longQuestion, { exact: true }).click();
  await expect(boxes.last()).toBeChecked();
});
