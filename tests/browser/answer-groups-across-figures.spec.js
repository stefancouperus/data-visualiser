import { expect, test } from "@playwright/test";

const button = (root, name) => root.getByRole("button", { name, exact: true });
const checkbox = (root, name) =>
  root.getByRole("checkbox", { name, exact: true });

async function startWithCombinedScores(page) {
  await page.goto("/");
  const picker = page.waitForEvent("filechooser");
  await button(page, "Upload Qualtrics export").click();
  await (
    await picker
  ).setFiles({
    name: "visits.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Rating,Campus\n1,North\n2,South\n3,North\n4,North\n5,North\n5,South\n,South",
    ),
  });
  await checkbox(page, "Rating").check();
  await button(page, "Preview charts").click();
  await button(page, "Combine answer options").click();
  const dialog = page.getByRole("dialog");
  for (const value of ["4", "5"]) await checkbox(dialog, value).check();
  await dialog.getByLabel("Name for these answers").fill("High");
  await button(dialog, "Apply combinations").click();
}

test("original-score charts are marked and a change in one comparison panel reaches the other", async ({ page }) => {
  await startWithCombinedScores(page);
  const gallery = page.locator(".preview-chart-list");
  await expect(gallery.locator('[data-chart="box"]')).toContainText("Original scores");
  await gallery.locator('[data-chart="stack"]').click();
  await expect(page.locator("#graphic0")).toContainText("High");
  await gallery.locator('[data-chart="box"]').click();
  await button(page, "Show combined answers").click();
  await button(page, "Fine-tune this figure").click();
  await button(page, "Compare two views").click();
  const right = page.locator('[data-panel="1"]');
  await button(right, "Edit answer groups").click();
  const dialog = page.getByRole("dialog");
  await button(dialog, "Change High").click();
  await dialog.getByLabel("Name for these answers").fill("Higher ratings");
  await button(dialog, "Apply combinations").click();
  for (const id of ["#graphic0", "#graphic1"])
    await expect(page.locator(id + ' [data-code="Higher ratings"]').first()).toBeVisible();
});

test("combined scores survive changing the shortlist and a saved figure keeps its own categories", async ({
  page,
}) => {
  await startWithCombinedScores(page);
  await button(page, "Change questions").click();
  await checkbox(page, "Campus").check();
  await checkbox(page, "Rating").uncheck();
  await button(page, "Preview charts").click();
  await expect(page.locator("#graphic0")).not.toContainText("High");
  await page.reload();
  await button(page, "Change questions").click();
  await checkbox(page, "Rating").check();
  await checkbox(page, "Campus").uncheck();
  await button(page, "Preview charts").click();
  const combined = page.locator('#graphic0 [data-code="High"]').first();
  await expect(combined).toBeVisible();
  await page.locator('[data-chart="dots"]').click();
  await combined.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("3 records in selection");
  await button(dialog, "Close").click();

  await button(page, "Fine-tune this figure").click();
  await button(page, "Save visual").click();
  await dialog.getByLabel("Visual name").fill("Grouped ratings");
  await button(dialog, "Save to project").click();
  await button(page, "Explore").click();
  await button(page, "Undo answer grouping").click();
  await expect(combined).toHaveCount(0);
  await button(page, "Save and export").click();
  const saved = page
    .locator(".check-item")
    .filter({ hasText: "Grouped ratings" });
  await button(saved, "Open visual").click();
  await expect(combined).toBeVisible();
});

test("manual and bot comparisons use the same combined scores on either axis and link to the original records", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("dv-session", "test"));
  await page.route("**/ask", (route) =>
    route.fulfill({
      json: {
        answer: JSON.stringify({
          action: "draw",
          task: "group",
          x: "c1",
          y: "c0",
          chart: "grid",
          measure: "count",
        }),
      },
    }),
  );
  await startWithCombinedScores(page);
  await button(page, "Change questions").click();
  await checkbox(page, "Campus").check();
  await button(page, "Preview charts").click();
  await page
    .getByLabel("What would you like to find out?")
    .selectOption("group");
  await page.locator('[data-key="x"]').selectOption("c0");
  await page.locator('[data-key="y"]').selectOption("c1");
  await page.locator('[data-chart="grid"]').click();
  const dialog = page.getByRole("dialog");
  async function checkNorthRatings(code, source) {
    await page
      .locator(`#graphic0 [data-code="${code}"][data-source="${source}"]`)
      .click();
    await expect(dialog).toContainText("2 records in selection");
    for (const value of ["4", "5"])
      await expect(
        dialog.getByRole("cell", { name: value, exact: true }),
      ).toHaveCount(1);
    await button(dialog, "Close").click();
  }
  await checkNorthRatings("High", "North");
  await button(page, "Data bot").click();
  await page
    .locator("#question")
    .fill("Draw a heatmap with the two axes reversed.");
  const request = page.waitForRequest("**/ask");
  await button(page, "Send").click();
  const { views } = (await request).postDataJSON().context;
  expect(views[0].records).toContainEqual(
    expect.objectContaining({ label: "High", group: "North", n: 2 }),
  );
  await expect(page.locator('[data-key="x"]')).toHaveValue("c1");
  await button(page.locator("#data-bot"), "Close").click();
  await checkNorthRatings("North", "High");
});
