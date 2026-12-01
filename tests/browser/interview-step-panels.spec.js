import { test, expect } from "@playwright/test";
import { enterResearchGoal } from "./exploration-helpers.js";

const button = (root, name) => root.getByRole("button", { name, exact: true });
const stepNames = [
  "Upload transcripts",
  "Set up your codebook",
  "Apply your labels",
];
const panelIds = ["iv-step-upload", "iv-step-codebook", "iv-step-apply"];
const navigation = (page) =>
  page.getByRole("navigation", { name: "Interview coding steps" });
const step = (page, n) =>
  button(navigation(page), `Step ${n}. ${stepNames[n - 1]}`);
const transcript = (name, text) => ({
  name,
  mimeType: "text/plain",
  buffer: Buffer.from(text),
});

async function upload(page, control, file) {
  const chooser = page.waitForEvent("filechooser");
  await control.click();
  await (await chooser).setFiles(file);
}

async function expectActivePanel(page, n) {
  const panels = page.locator(panelIds.map((id) => "#" + id).join(","));
  await expect(panels).toHaveCount(1);
  await expect(panels).toHaveAttribute("id", panelIds[n - 1]);
  await expect(panels).toBeVisible();
  const nav = navigation(page);
  await expect(nav.getByRole("button")).toHaveCount(3);
  await expect(nav.locator("[aria-current]")).toHaveCount(1);
  await expect(step(page, n)).toHaveAttribute("aria-current", "location");
  const backgrounds = await nav
    .getByRole("button")
    .evaluateAll((buttons) =>
      buttons.map((button) => getComputedStyle(button).backgroundColor),
    );
  expect(
    backgrounds.filter((colour) => colour === backgrounds[n - 1]),
  ).toHaveLength(1);
}

test("the keyboard switches one highlighted interview panel at a time on desktop and phone", async ({
  page,
}) => {
  await page.goto("/");
  await upload(
    page,
    button(page, "Upload uncoded transcripts"),
    transcript("Museum.txt", "I like evening opening hours."),
  );
  await expectActivePanel(page, 1);
  for (const width of [1200, 360]) {
    await page.setViewportSize({ width, height: 800 });
    const buttons = navigation(page).getByRole("button");
    const boxes = await buttons.evaluateAll((elements) =>
      elements.map((el) => {
        const { top, left, right } = el.getBoundingClientRect();
        return { top, left, right };
      }),
    );
    expect(
      Math.max(...boxes.map((b) => b.top)) -
        Math.min(...boxes.map((b) => b.top)),
    ).toBeLessThan(2);
    expect(boxes[0].right).toBeLessThanOrEqual(boxes[1].left);
    expect(boxes[1].right).toBeLessThanOrEqual(boxes[2].left);
    expect(boxes[0].left).toBeGreaterThanOrEqual(0);
    expect(boxes[2].right).toBeLessThanOrEqual(width);
    for (const n of [2, 3, 1]) {
      await step(page, n).focus();
      await page.keyboard.press("Enter");
      await expectActivePanel(page, n);
    }
  }
});

test("a later transcript and an edited category and label stay in sync across interview panels", async ({
  page,
}) => {
  await page.addInitScript(() =>
    sessionStorage.setItem("dv-session", "synthetic"),
  );
  await page.goto("/");
  const source = "Hilltop.txt";
  await upload(
    page,
    button(page, "Upload uncoded transcripts"),
    transcript("Riverside.txt", "The central branch opens early."),
  );
  await enterResearchGoal(page);
  await expectActivePanel(page, 2);
  await step(page, 1).click();
  await button(page, "Add transcripts").click();
  const dialog = page.getByRole("dialog");
  await upload(
    page,
    button(dialog, "Choose files"),
    transcript(source, "I borrow books to read on the train."),
  );
  await expect(navigation(page)).toContainText("2 uploaded");
  await step(page, 2).click();
  await button(page, "Develop labels from passages (inductive)").click();
  await button(page, "Data bot suggests labels").click();
  await expect(dialog.getByLabel(source, { exact: true })).toBeVisible();
  await button(dialog, "Close").click();

  await button(page, "Enter labels manually").click();
  await dialog.locator("[data-label]").fill("Borrowing");
  await button(dialog, "Use these labels").click();
  await expectActivePanel(page, 3);
  const application = page.locator("#iv-step-apply");
  await application.getByRole("button", { name: new RegExp(source) }).click();
  await expect(application.locator(".iv-text")).toContainText("I borrow books");
  await expect(application.locator(".iv-text .iv-chip")).toHaveCount(0);
  await button(application, "Code manually").click();
  await dialog
    .getByRole("checkbox", { name: "Borrowing", exact: true })
    .check();
  await button(dialog, "Save passage coding").click();
  await expect(application.locator(".iv-text .iv-chip")).toHaveText(
    "Borrowing",
  );

  await step(page, 2).click();
  await button(page, "Manage labels").click();
  await dialog
    .getByLabel("Choose a label")
    .selectOption({ label: "Borrowing" });
  await dialog.getByLabel("Label name").fill("Borrowed books");
  await dialog.getByLabel("Category (optional)").fill("Library use");
  await button(dialog, "Save label").click();
  await expect(page.locator("#iv-step-codebook")).toContainText("Library use");
  await step(page, 3).click();
  await expect(application.locator(".iv-text .iv-chip")).toHaveText(
    "Borrowed books",
  );
  await button(application, "Code manually").click();
  await expect(
    dialog.getByRole("checkbox", { name: "Borrowed books", exact: true }),
  ).toBeChecked();
  await button(dialog, "Close").click();
  await page.goBack();
  await expectActivePanel(page, 2);
  await page.reload();
  await expectActivePanel(page, 2);
  await page.goForward();
  await expectActivePanel(page, 3);
  await expect(application.locator("#iv-source-heading")).toHaveText(source);
  await expect(application.locator(".iv-text .iv-chip")).toHaveText(
    "Borrowed books",
  );
  await application.getByRole("button", { name: /Riverside\.txt/ }).click();
  await expect(application.locator(".iv-text .iv-chip")).toHaveCount(0);
});

test("a bot draft finishing in the background updates its step without taking the student away from Upload", async ({
  page,
}) => {
  await page.addInitScript(() =>
    sessionStorage.setItem("dv-session", "synthetic"),
  );
  await page.goto("/");
  await upload(
    page,
    button(page, "Upload uncoded transcripts"),
    transcript("Lakeside.txt", "The evening schedule helps me visit."),
  );
  await enterResearchGoal(page);
  await button(page, "Develop labels from passages (inductive)").click();
  await button(page, "Data bot suggests labels").click();

  let releaseRequest;
  const request = new Promise((resolve) => {
    releaseRequest = resolve;
  });
  await page.route("https://tutor.example.test/ask", releaseRequest, {
    times: 1,
  });
  await button(page.getByRole("dialog"), "Send selected passages").click();
  const route = await request;
  await step(page, 1).click();
  await expectActivePanel(page, 1);
  const passage = route.request().postDataJSON().context.passages[0];
  await route.fulfill({
    json: {
      answer: JSON.stringify({
        suggestions: [
          {
            id: passage.id,
            code: "Opening hours",
            definition: "Access outside daytime hours",
            quote: passage.text,
            reason: "The participant mentions an evening schedule.",
          },
        ],
      }),
    },
  });
  await expect(step(page, 2)).toContainText("Manual review required");
  await expectActivePanel(page, 1);
  await step(page, 2).click();
  await button(page, "Review draft labels").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("[name=iv-draft-label]")).toHaveValue(
    "Opening hours",
  );
  await button(dialog, "Use these labels").click();
  await expectActivePanel(page, 3);
  await expect(page.locator(".iv-text .iv-chip")).toHaveCount(0);
  await expect(button(page, "Code with the bot")).toBeEnabled();
});
