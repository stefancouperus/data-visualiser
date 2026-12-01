import { openInterviewStep } from "./exploration-helpers.js";
import { test, expect } from "@playwright/test";

const goal = "How do commuters describe unreliable transport?";
const transcript =
  "Yesterday I missed the last bus.\nI try to cycle when I can.";
const button = (page, name) => page.getByRole("button", { name, exact: true });

async function uploadInterview(page) {
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await button(page, "Upload uncoded transcripts").click();
  await (
    await chooser
  ).setFiles({
    name: "Journeys.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(transcript),
  });
}

test("the inline bot asks for the goal before coding and uses it for the selected passages", async ({
  page,
}) => {
  const requests = [];
  await page.route("https://tutor.example.test/session", (route) =>
    route.fulfill({ json: { token: "test-goal-session" } }),
  );
  await page.route("https://tutor.example.test/ask", (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({
      json: { answer: JSON.stringify({ suggestions: [] }) },
    });
  });
  await uploadInterview(page);
  const access = page.getByLabel("Workshop course code");
  await expect(access).toBeVisible();
  await expect(
    page.locator("#workflow-goal, .iv-paper, #data-bot"),
  ).toHaveCount(0);
  await button(page, "Data bot").click();
  await expect(access).toBeFocused();
  await access.fill("synthetic-class");
  await access.press("Enter");
  const field = page.getByRole("textbox", {
    name: "What do you want to find out?",
  });
  await expect(field).toBeFocused();
  await field.fill(goal);
  await button(page, "Continue to coding").click();
  await expect(page.locator(".workspace-goal")).toContainText(goal);
  await page.locator('[data-act="iv-method"][data-method="inductive"]').click();
  await page.locator('[data-act="iv-sample"]').click();
  await expect(page.locator("#iv-focus")).toHaveValue(goal);
  expect(requests).toHaveLength(0);
  await button(page, "Send selected passages").click();
  await expect.poll(() => requests.length).toBe(1);
  expect(requests[0].context.guide.focus).toBe(goal);
});

test("a goal drafted without bot access survives reopening and can be edited during coding", async ({
  page,
}) => {
  const calls = [];
  await page.route("https://tutor.example.test/**", (route) => {
    calls.push(route.request().url());
    return route.abort();
  });
  await uploadInterview(page);
  await button(page, "Continue without the bot").click();
  await page.locator("#workflow-goal").fill(goal);
  await button(page, "Data visualiser home").click();
  await page.locator('[data-act="recoverCoding"]').click();
  await expect(page.locator("#workflow-goal")).toHaveValue(goal);
  await button(page, "Continue to coding").click();
  await button(page, "Edit goal").click();
  await page
    .locator("#research-focus")
    .fill("Which alternatives do commuters use?");
  await button(page, "Save project focus").click();
  await button(page, "Data visualiser home").click();
  await page.locator('[data-act="recoverCoding"]').click();
  await expect(page.locator(".workspace-goal")).toContainText(
    "Which alternatives do commuters use?",
  );
  await openInterviewStep(page, "apply");
  await expect(page.locator(".iv-paper")).toBeVisible();
  await expect(page.locator("#workflow-goal")).toHaveCount(0);
  expect(calls).toEqual([]);
});

test("a written document can become an interview project and continue to coding without a goal", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByText("Other file types", { exact: true }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.locator('[data-act="upload"][data-route="text"]').click();
  await (
    await chooser
  ).setFiles({
    name: "Interview.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(transcript),
  });
  await button(page, "Use the interview coding workspace").click();
  await button(page, "Continue without the bot").click();
  await button(page, "Continue to coding").click();
  await openInterviewStep(page, "apply");
  await expect(page.locator(".iv-paper")).toContainText("Yesterday I missed");
  await expect(button(page, "Add research goal")).toBeVisible();
});

test("browser Back and Forward revisit the interview goal and coding with the student's method and passages intact", async ({
  page,
}) => {
  await uploadInterview(page);
  await button(page, "Continue without the bot").click();
  await page.locator("#workflow-goal").fill(goal);
  await button(page, "Continue to coding").click();
  await button(page, "Develop labels from passages (inductive)").click();
  await openInterviewStep(page, "apply");
  await page.locator("[data-act=iv-select]").nth(1).click();
  await page.goBack();
  await expect(button(page, "Enter labels manually")).toBeVisible();

  await page.goBack();
  await expect(page.locator("#workflow-goal")).toHaveValue(goal);
  await page.goForward();
  await expect(button(page, "Enter labels manually")).toBeVisible();
  await page.goForward();
  await expect(page.locator(".iv-selected")).toContainText("I try to cycle");

  await button(page, "Save and export").click();
  await page.goBack();
  await expect(page.locator(".iv-selected")).toContainText("I try to cycle");
  await page.goBack();
  await expect(button(page, "Enter labels manually")).toBeVisible();
  await page.goBack();
  await expect(page.locator("#workflow-goal")).toHaveValue(goal);
});
