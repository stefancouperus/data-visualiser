import { expect, test } from "@playwright/test";

const wording =
  "Thinking about your most recent journey across the country, how often did you compare the available routes before choosing which service to take, including connections and transfers?";
async function upload(page) {
  await page.goto("/");
  const file = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Upload Qualtrics export" }).click();
  await (
    await file
  ).setFiles({
    name: "travel.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `StartDate,EndDate,Q1,Q2_TEXT\nStart Date,End Date,"${wording}",Other reasons\n2026,2026,Sometimes,Personal response\n2026,2026,Never,Another response`,
    ),
  });
  await expect(
    page.getByRole("heading", { name: "Choose your survey questions" }),
  ).toBeVisible();
}

test("hovering or focusing a question reveals its full wording and options without selecting it", async ({
  page,
}) => {
  await upload(page);
  const title = page.locator(".survey-question-text").first();
  const panel = page.locator("#survey-question-preview");
  const info = page.getByRole("button", {
    name: "Question details for " + wording,
    exact: true,
  });
  await title.hover();
  await expect(panel).toBeVisible();
  await expect(panel.locator("strong")).toHaveText(wording);
  await expect(panel.getByRole("listitem")).toHaveText(["Never", "Sometimes"]);
  const selected = page.getByRole("checkbox", { name: wording, exact: true });
  await expect(selected).not.toBeChecked();
  await panel.hover();
  await expect(panel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await info.focus();
  await expect(panel).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(panel).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(info).toBeFocused();
  await expect(panel).toBeHidden();
  await expect(selected).not.toBeChecked();
});

test("touch can open and close a question preview and an open response stays private", async ({
  browser,
}) => {
  const context = await browser.newContext({
    hasTouch: true,
    viewport: { width: 375, height: 720 },
  });
  const page = await context.newPage();
  try {
    await upload(page);
    const info = page.getByRole("button", {
      name: "Question details for Other reasons",
    });
    await info.tap();
    const panel = page.locator("#survey-question-preview");
    await expect(panel).toBeVisible();
    await expect(panel).toContainText("Respondents write their own answer.");
    await expect(panel).not.toContainText("Personal response");
    const box = await panel.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(720);
    await panel.getByRole("button", { name: "Close question details" }).tap();
    await expect(panel).toBeHidden();
    await expect(
      page.getByRole("checkbox", { name: "Other reasons" }),
    ).not.toBeChecked();
  } finally {
    await context.close();
  }
});

test("the last question's open details leave Preview charts clickable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await upload(page);
  await page.getByRole("checkbox", { name: wording, exact: true }).check();
  await page.locator(".survey-question-text").last().hover();
  const panel = page.locator("#survey-question-preview");
  await expect(panel).toBeVisible();
  const next = page.getByRole("button", { name: "Preview charts" });
  expect(
    await next.evaluate((button) => {
      const { x, y, width, height } = button.getBoundingClientRect();
      return button.contains(
        document.elementFromPoint(x + width / 2, y + height / 2),
      );
    }),
  ).toBe(true);
  await next.click();
  await expect(page.locator("#preview-controls")).toBeVisible();
});

test("a long list of answer options remains scrollable in a short viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 480, height: 550 });
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Upload Qualtrics export" }).click();
  const rows = Array.from(
    { length: 50 },
    (_, i) => "2026,2026,Option " + (i + 1) + " with a longer answer label",
  );
  await (
    await chooser
  ).setFiles({
    name: "choices.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      [
        "StartDate,EndDate,Q1",
        "Start Date,End Date,Which option did you choose?",
        ...rows,
      ].join("\n"),
    ),
  });
  const button = page.getByRole("button", {
    name: "Question details for Which option did you choose?",
  });
  await button.click();
  const panel = page.locator("#survey-question-preview");
  await expect(panel.getByRole("listitem")).toHaveCount(50);
  expect(
    await panel.evaluate((node) => node.scrollHeight > node.clientHeight),
  ).toBe(true);
  await panel.getByRole("listitem").last().scrollIntoViewIfNeeded();
  await expect(panel.getByRole("listitem").last()).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
});

test("a student can supply an unobserved answer in its actual questionnaire order from the question details", async ({
  page,
}) => {
  await upload(page);
  await page
    .getByRole("button", {
      name: "Question details for " + wording,
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: "Edit answer options", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Answer options in display order", { exact: false })
    .fill("Always\nSometimes\nNever");
  await dialog.getByRole("button", { name: "Apply", exact: true }).click();
  await page
    .getByRole("button", {
      name: "Question details for " + wording,
      exact: true,
    })
    .click();
  await expect(
    page.locator("#survey-question-preview").getByRole("listitem"),
  ).toHaveText(["Always", "Sometimes", "Never"]);
});
