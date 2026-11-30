import { test, expect } from "@playwright/test";

const button = (page, name) => page.getByRole("button", { name, exact: true });
test("review goal-based survey suggestions, edit roles and restrict charts, evidence and bot context", async ({
  page,
}) => {
  const payloads = [];
  await page.addInitScript(() => sessionStorage.setItem("dv-session", "test"));
  await page.route("**/ask", (route) => {
    payloads.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        answer: JSON.stringify({
          suggestions: [
            { id: "c0", roles: ["outcome"], reason: "Measures the attitude." },
            {
              id: "c1",
              roles: ["grouping", "open"],
              reason: "Compares study years.",
            },
            { id: "fake", roles: ["grouping"], reason: "Unavailable" },
          ],
        }),
      },
    });
  });
  await page.goto("/");
  const picker = page.waitForEvent("filechooser");
  await button(page, "Upload Qualtrics export").click();
  await (
    await picker
  ).setFiles({
    name: "attitudes.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Support,Year,Unrelated,Instructions for this survey\nYes,First,Pomelo,\nNo,Second,Melon,\nYes,First,Kiwi,",
    ),
  });
  await button(page, "Continue").click();
  await button(page, "Confirm and explore").click();
  await expect(page.locator("#graphic0")).toHaveCount(0);
  await expect(button(page, "Fine-tune figure")).toBeDisabled();
  await page
    .locator("#workflow-goal")
    .fill("Does support differ by study year?");
  await page.locator('[data-act="continue-goal"]').click();
  await expect(button(page, "Preview charts")).toBeDisabled();
  await button(page, "Suggest questions for my goal").click();
  await expect(page.getByRole("dialog")).toContainText(
    "Measures the attitude.",
  );
  await expect(page.getByRole("dialog")).not.toContainText("Unavailable");
  expect(JSON.stringify(payloads)).not.toContain("Pomelo");
  expect(JSON.stringify(payloads)).not.toContain(
    "Instructions for this survey",
  );
  await button(page, "Add checked questions and roles").click();
  await expect(page.locator('[data-survey-field="c0"]')).toBeChecked();
  await expect(page.locator('[data-survey-field="c2"]')).not.toBeChecked();
  await button(page, "Set role for Support").click();
  await page.getByRole("checkbox", { name: /Explanatory/ }).check();
  await button(page, "Save roles").click();
  await expect(
    page.locator("[data-survey-row]").filter({ hasText: "Support" }),
  ).toContainText("Explanatory");
  await button(page, "Preview charts").click();
  await expect(
    page.getByRole("group", { name: "Chart previews" }).locator("img").first(),
  ).toBeVisible();
  await expect(button(page, "Edit visual")).toHaveCount(0);
  await expect(page.locator("#graphic0 svg")).toBeVisible();
  await expect(page.locator("#graphic0 svg")).toContainText("First");
  await expect(page.locator("#graphic0 svg")).toContainText("Second");
  await page.goBack();
  await expect(page.locator('[data-survey-field="c0"]')).toBeChecked();
  await page.goForward();
  await expect(page.locator("#graphic0 svg")).toBeVisible();
  await expect(page.locator(".survey-scope-summary")).toContainText(
    "2 questions",
  );
  await expect(page.locator(".content")).not.toContainText("Unrelated");
  await button(page, "Read underlying responses").click();
  await expect(page.getByRole("dialog")).not.toContainText("Unrelated");
  await button(page.getByRole("dialog"), "Close").click();
  await button(page, "Data bot").click();
  await page.locator(".bot-extras > summary").click();
  await button(page, "What the bot can see").click();
  await page.getByText("Inspect current context").click();
  await expect(page.getByRole("dialog").locator("pre")).toContainText(
    "Support",
  );
  await expect(page.getByRole("dialog").locator("pre")).not.toContainText(
    "Unrelated",
  );
  await button(page.getByRole("dialog"), "Close").click();
  await button(page, "Change questions").click();
  await page.locator('[data-survey-field="c0"]').uncheck();
  await button(page, "Preview charts").click();
  await page.locator('[data-act="finish-survey-figure"]').click();
  await expect(button(page, "Edit visual")).toBeVisible();
  await button(page, "Compare two views").click();
  await expect(page.locator(".survey-scope-summary")).toContainText(
    "1 question",
  );
  await expect(page.locator("#graphic0 svg")).toBeVisible();
  await expect(page.locator("#graphic1 svg")).toBeVisible();
  await expect(page.locator(".pair")).not.toContainText("Support");
});

test("changing a role on the previous shortlist redraws the figure by group", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("dv-session", "test"));
  await page.goto("/");
  const picker = page.waitForEvent("filechooser");
  await button(page, "Upload Qualtrics export").click();
  await (
    await picker
  ).setFiles({
    name: "commute.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Transport,Campus\nBus,North\nBike,South\nBus,South"),
  });
  await button(page, "Continue").click();
  await button(page, "Confirm and explore").click();
  await page.locator('[data-act="continue-goal"]').click();
  for (const box of await page.locator("[data-survey-field]").all())
    await box.check();
  await button(page, "Preview charts").click();
  await expect(page.locator("#graphic0 [data-survey-question]")).toHaveCount(0);
  await button(page, "Change questions").click();
  await button(page, "Set role for Campus").click();
  await page.getByRole("checkbox", { name: /Grouping/ }).check();
  await button(page, "Save roles").click();
  await button(page, "Keep previous selection").click();
  await expect(page.locator("#graphic0 [data-survey-question]")).toHaveCount(1);
  await expect(page.locator("#graphic0")).toContainText("North");
  await expect(page.locator("#graphic0")).toContainText("South");
  await page.reload();
  await button(page, "Resume project").click();
  await expect(page.locator("#graphic0 [data-survey-question]")).toHaveCount(1);
});

test("a named grouping question can move out of the plotted outcomes", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("dv-session", "test"));
  await page.goto("/");
  const picker = page.waitForEvent("filechooser");
  await button(page, "Upload Qualtrics export").click();
  await (
    await picker
  ).setFiles({
    name: "local.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Vote,Trust,Duty,Study year\nYes,High,Often,First\nNo,Low,Rarely,Final\nYes,Low,Often,Final",
    ),
  });
  await button(page, "Continue").click();
  await button(page, "Confirm and explore").click();
  await page.locator('[data-act="continue-goal"]').click();
  for (const box of await page.locator("[data-survey-field]").all())
    await box.check();
  await button(page, "Preview charts").click();
  await expect(page.locator(".selection-editor")).toContainText("Study year");
  await button(page, "Data bot").click();
  await page
    .locator("#question")
    .fill("Could you split these patterns by study year?");
  await button(page, "Send").click();
  await expect(page.locator("#graphic0 [data-survey-question]")).toHaveCount(3);
  await expect(page.locator("#graphic0")).toContainText("First");
  await expect(page.locator(".survey-scope-summary")).toContainText(
    "4 questions",
  );
});

test("a late list of suggested questions cannot reopen over a different project", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("dv-session", "test"));
  let release;
  const paused = new Promise((resolve) => {
    release = resolve;
  });
  let requestArrived;
  const requested = new Promise((resolve) => {
    requestArrived = resolve;
  });
  await page.route("**/ask", async (route) => {
    requestArrived();
    await paused;
    await route
      .fulfill({
        json: {
          answer: JSON.stringify({
            suggestions: [
              { id: "c0", roles: ["outcome"], reason: "Old suggestion" },
            ],
          }),
        },
      })
      .catch(() => {});
  });
  await page.goto("/");
  async function open(name) {
    const picker = page.waitForEvent("filechooser");
    await button(page, "Upload Qualtrics export").click();
    await (
      await picker
    ).setFiles({
      name: name + ".csv",
      mimeType: "text/csv",
      buffer: Buffer.from(name + ",Group\nYes,First\nNo,Second"),
    });
    await button(page, "Continue").click();
    await button(page, "Confirm and explore").click();
    await page.locator("#workflow-goal").fill("How do the groups differ?");
    await page.locator('[data-act="continue-goal"]').click();
  }
  await open("Former");
  await button(page, "Suggest questions for my goal").click();
  await requested;
  await button(page, "Home").click();
  await open("New");
  release();
  await expect(page.locator("[data-survey-row]").first()).toContainText("New");
  await expect(page.locator(".content")).not.toContainText("Former");
  await expect(page.locator("#dialog")).not.toBeVisible();
  await expect(page.locator('[data-survey-field="c0"]')).not.toBeChecked();
});

test("a late suggestion keeps the open role editor and can be reviewed without asking twice", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("dv-session", "test"));
  let receive;
  const response = new Promise((resolve) => {
    receive = resolve;
  });
  let calls = 0;
  await page.route("**/ask", async (route) => {
    calls++;
    await response;
    await route.fulfill({
      json: {
        answer: JSON.stringify({
          suggestions: [
            { id: "c0", roles: ["outcome"], reason: "Measures access." },
          ],
        }),
      },
    });
  });
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await button(page, "Upload Qualtrics export").click();
  await (
    await chooser
  ).setFiles({
    name: "access.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Access,Place\nEasy,North\nHard,South"),
  });
  await button(page, "Continue").click();
  await button(page, "Confirm and explore").click();
  await page.locator("#workflow-goal").fill("How easy is access?");
  await page.locator('[data-act="continue-goal"]').click();
  await page.locator('[data-survey-field="c0"]').check();
  await button(page, "Suggest questions for my goal").click();
  await expect(page.locator("#bot-task-status")).toContainText(
    "Finding questions",
  );
  await expect(button(page, "Suggest questions for my goal")).toBeDisabled();
  await button(page, "Set role for Access").click();
  await page.getByRole("checkbox", { name: /Explanatory/ }).check();
  receive();
  await expect(page.locator('[data-act="suggest-survey-fields"]')).toHaveText(
    "Review suggested questions",
  );
  await expect(page.getByRole("dialog")).toHaveAccessibleName(
    "Set question role",
  );
  await button(page, "Save roles").click();
  await button(page, "Review suggested questions").click();
  await expect(page.getByRole("dialog")).toHaveAccessibleName(
    "Suggested questions",
  );
  expect(calls).toBe(1);
});
