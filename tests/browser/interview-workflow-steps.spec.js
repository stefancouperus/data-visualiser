import { expect, test } from "@playwright/test";
import { enterResearchGoal } from "./exploration-helpers.js";

const button = (root, name) => root.getByRole("button", { name, exact: true });
const transcript = (name, text) => ({
  name,
  mimeType: "text/plain",
  buffer: Buffer.from(text),
});
async function selectFiles(page, from, files) {
  const picker = page.waitForEvent("filechooser");
  await from.click();
  await (await picker).setFiles(files);
}

test("students can assemble a collection before choosing a codebook and jump between all three steps", async ({
  page,
}) => {
  await page.goto("/");
  await selectFiles(page, button(page, "Upload uncoded transcripts"), [
    transcript("Riverside.txt", "I usually travel by train."),
    transcript("Hilltop.txt", "I walk to my office."),
  ]);
  const steps = page.getByRole("navigation", {
    name: "Interview coding steps",
  });
  await expect(steps.getByRole("button")).toHaveCount(3);
  await expect(steps).toContainText("2 uploaded");
  const panel = page.locator(
    "#iv-step-upload, #iv-step-codebook, #iv-step-apply",
  );
  const checkStep = async (label, id) => {
    await expect(panel).toHaveCount(1);
    await expect(panel).toHaveAttribute("id", "iv-step-" + id);
    const selected = steps.locator("[aria-current=location]");
    await expect(selected).toHaveCount(1);
    await expect(selected).toHaveAccessibleName(label);
  };
  await checkStep("Step 1. Upload transcripts", "upload");
  const upload = page.locator("#iv-step-upload");
  await button(upload, "Add transcripts").click();
  await selectFiles(page, button(page.getByRole("dialog"), "Choose files"), [
    transcript("Westside.txt", "My neighbour cycles to work."),
  ]);
  await expect(steps).toContainText("3 uploaded");
  await upload
    .getByText("3 transcripts in this project", { exact: true })
    .click();
  await expect(upload.getByRole("listitem")).toHaveText([
    "Riverside.txt",
    "Hilltop.txt",
    "Westside.txt",
  ]);
  await enterResearchGoal(page);
  await checkStep("Step 2. Set up your codebook", "codebook");
  await button(steps, "Step 2. Set up your codebook").click();
  const setup = page.locator("#iv-step-codebook");
  await expect(
    setup.getByRole("heading", { name: "2. Set up your codebook" }),
  ).toBeFocused();
  await expect(setup.locator("[data-act=iv-method]")).toHaveCount(2);
  await expect(setup.locator(".iv-method-options")).toHaveCount(0);
  await button(setup, "Extract labels from a codebook (deductive)").click();
  await expect(button(setup, "Enter codebook manually")).toBeVisible();
  await expect(
    button(setup, "Data bot extracts labels from an uploaded codebook"),
  ).toBeVisible();
  await button(setup, "Develop labels from passages (inductive)").click();
  await expect(button(setup, "Enter labels manually")).toBeVisible();
  await expect(button(setup, "Data bot suggests labels")).toBeVisible();
  await expect(button(setup, "Enter codebook manually")).toHaveCount(0);
  await button(steps, "Step 3. Apply your labels").click();
  await checkStep("Step 3. Apply your labels", "apply");
  const apply = page.locator("#iv-step-apply");
  await expect(
    apply.getByRole("heading", { name: "3. Apply your labels" }),
  ).toBeFocused();
  await expect(apply.locator("[data-act=iv-source]")).toHaveCount(3);
  await expect(button(apply, "Code manually")).toBeDisabled();
  await expect(button(apply, "Code with the bot")).toBeDisabled();
  await button(steps, "Step 1. Upload transcripts").click();
  await checkStep("Step 1. Upload transcripts", "upload");
  await expect(upload.getByRole("heading")).toBeFocused();
  await page.goBack();
  await expect(
    apply.getByRole("heading", { name: "3. Apply your labels" }),
  ).toBeFocused();
  await page.goBack();
  await expect(
    setup.getByRole("heading", { name: "2. Set up your codebook" }),
  ).toBeFocused();
  await expect(button(setup, "Enter labels manually")).toBeVisible();
  await page.goForward();
  await expect(button(steps, "Step 3. Apply your labels")).toHaveAttribute(
    "aria-current",
    "location",
  );
  await button(page, "Data visualiser home").click();
  await button(page, "Resume coding project").click();
  await expect(
    apply.getByRole("heading", { name: "3. Apply your labels" }),
  ).toBeFocused();
});
