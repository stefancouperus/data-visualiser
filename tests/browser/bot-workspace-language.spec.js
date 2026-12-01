import { expect, test } from "@playwright/test";
import { selectSurveyQuestions } from "./exploration-helpers.js";

test("the tutor follows the preview into Fine-tune and distinguishes figure wording from the counts", async ({
  page,
}) => {
  const calls = [];
  await page.addInitScript(() => sessionStorage.setItem("dv-session", "test"));
  await page.route("**/ask", (route) => {
    calls.push(route.request().postDataJSON().context);
    return route.fulfill({
      json: {
        answer: JSON.stringify({
          action: "answer",
          readingChoices: { left: 0 },
          explanation: "I cannot see a figure.",
        }),
      },
    });
  });
  const button = (root, name) =>
    root.getByRole("button", { name, exact: true });
  await page.goto("/");
  const file = page.waitForEvent("filechooser");
  await button(page, "Upload Qualtrics export").click();
  await (
    await file
  ).setFiles({
    name: "occasion.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Journey,Mode\nShort,Walk\nLong,Bus\nShort,Bus"),
  });
  await selectSurveyQuestions(page);
  await button(page, "Data bot").click();
  const bot = page.locator("#data-bot");
  async function send(text) {
    await bot.locator("#question").fill(text);
    await button(bot, "Send").click();
  }
  await send("How can I change the title of this preview?");
  await expect(bot.locator(".msg-assistant").last()).toContainText(
    "Fine-tune this figure first",
  );
  await send("Show my visual as a data table");
  await expect(bot.locator(".msg-assistant").last()).toContainText(
    "Created data table",
  );
  expect(calls).toHaveLength(0);
  await send("What does this preview show?");
  await expect.poll(() => calls.length).toBe(1);
  await expect(bot.locator(".msg-assistant")).toHaveCount(3);
  expect(calls[0].requestedOutput).toBe("explain");
  expect(calls[0].workspace.screen).toBe("Explore your data");
  expect(calls[0].views[0].appearance.chart).toBe("Data table");
  expect(calls[0].workspace.controls).toContain("Fine-tune this figure");
  await expect(bot.locator(".msg-assistant").last()).not.toContainText(
    "I cannot see",
  );
  await button(bot, "Close").click();
  await button(page, "Fine-tune this figure").click();
  await button(page, "Edit visual").click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog,
    await page.locator("#notice").textContent(),
  ).toBeVisible();
  await dialog.getByLabel("Figure title").fill("Length of local journeys");
  await dialog.getByLabel("Note below the figure", { exact: true }).fill("");
  await button(dialog, "Apply to visual").click();
  await button(page, "Data bot").click();
  await send("Walk me through this visual");
  await expect.poll(() => calls.length).toBe(2);
  const c = calls.at(-1);
  expect(c.workspace.screen).toBe("Fine-tune your figure");
  expect(c.workspace.controls).toContain("Edit visual");
  expect(c.workspace.controls).toContain("Save visual");
  expect(c.workspace.controls).not.toContain("Fine-tune this figure");
  expect(c.views[0].appearance.title).toBe("Length of local journeys");
  expect(c.views[0].appearance.displayedNotes).toContainEqual({
    section: "Note below the figure",
    displayed: "",
  });
  expect(c.views[0].note).toMatch(/3/);
  expect(c.views[0].records).toHaveLength(2);
  await send("Where can I delete the explanation on my visual?");
  await expect(bot.locator(".msg-assistant").last()).toContainText(
    /^Data botOpen Edit visual/,
  );
  expect(calls).toHaveLength(2);
});
