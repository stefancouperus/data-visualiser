import { expect, test } from "@playwright/test";
import { enterResearchGoal, openInterviewStep } from "./exploration-helpers.js";
import { openBackup } from "./backup-helpers.js";

const button = (root, name) => root.getByRole("button", { name, exact: true });

test("paste interviews from Home and Step 1, correct a duplicate name and resume earlier coding", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  const dialog = page.getByRole("dialog");
  const name = dialog.getByRole("textbox", { name: /Interview name/i });
  const text = dialog.getByRole("textbox", { name: /Transcript/i });
  const submit = button(dialog, "Add transcript");
  await button(page, "Paste a transcript").click();
  await name.fill("Interview A");
  await text.fill("I vote because I feel a duty to take part.");
  await submit.click();
  await enterResearchGoal(page);
  await button(page, "Develop labels from passages (inductive)").click();
  await button(page, "Enter labels manually").click();
  await dialog.locator("[data-label]").fill("Civic duty");
  await button(dialog, "Use these labels").click();
  await button(page, "Code manually").click();
  await dialog.getByRole("checkbox", { name: "Civic duty", exact: true }).check();
  await button(dialog, "Save passage coding").click();

  await openInterviewStep(page, "upload");
  await button(page, "Paste a transcript").click();
  const paragraphs = ["Ik werk ’s avonds.", "Soms ben ik te laat om te stemmen."];
  await name.fill("Interview A");
  await text.fill(paragraphs.join("\n\n"));
  await submit.click();
  await expect(dialog.getByRole("alert")).toContainText("already uses the name");
  await expect(text).toHaveValue(paragraphs.join("\n\n"));
  await name.fill("Interview B");
  await submit.click();
  const steps = page.getByRole("navigation", { name: "Interview coding steps" });
  await expect(steps).toContainText("2 uploaded");
  await page.reload();
  await openInterviewStep(page, "apply");
  const panel = page.locator("#iv-step-apply");
  await panel.getByRole("button", { name: /Interview B/ }).click();
  await expect(panel.locator("#iv-source-heading")).toHaveText("Interview B");
  await expect(panel.locator(".iv-text [data-iv-text]")).toHaveText(paragraphs);
  await expect(panel.locator(".iv-text .iv-chip")).toHaveCount(0);
  await panel.getByRole("button", { name: /Interview A/ }).click();
  await expect(panel.locator("#iv-source-heading")).toHaveText("Interview A");
  await expect(panel.locator(".iv-text .iv-chip")).toHaveText("Civic duty");

  const download = page.waitForEvent("download");
  await button(page, "Save coding project").click();
  const chunks = [];
  for await (const chunk of await (await download).createReadStream()) chunks.push(chunk);
  const recipient = await browser.newPage();
  try {
    await recipient.goto("/");
    await openBackup(recipient, Buffer.concat(chunks));
    await openInterviewStep(recipient, "apply");
    const reopened = recipient.locator("#iv-step-apply");
    await reopened.getByRole("button", { name: /Interview A/ }).click();
    await expect(reopened.locator(".iv-text .iv-chip")).toHaveText("Civic duty");
    await reopened.getByRole("button", { name: /Interview B/ }).click();
    await expect(reopened.locator(".iv-text [data-iv-text]")).toHaveText(paragraphs);
  } finally {
    await recipient.close();
  }
});
