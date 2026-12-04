import { chooseProjectFile } from "./backup-helpers.js";
import { expect, test } from "@playwright/test";
import { newView } from "../../src/analysis.js";
import { corpus, texts } from "../../src/import.js";
import { fresh } from "../../src/project.js";
import { openInterviewStep } from "./exploration-helpers.js";

const button = (root, name) => root.getByRole("button", { name, exact: true });

async function chooseFile(page, opener, files) {
  const chooser = page.waitForEvent("filechooser");
  if (opener === "Open a saved project") await chooseProjectFile(page);
  else await button(page, opener).click();
  await (await chooser).setFiles(files);
}

async function askFromSidebar(page, message) {
  await button(page, "Data bot").click();
  await page.locator("#question").fill(message);
  await button(page, "Send").click();
}

async function expectStep(page, id) {
  await expect(
    page.locator("#iv-step-upload, #iv-step-codebook, #iv-step-apply"),
  ).toHaveCount(1);
  await expect(page.locator("#" + id)).toBeVisible();
  await expect(page.locator('[data-target="' + id + '"]')).toHaveAttribute(
    "aria-current",
    "location",
  );
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    sessionStorage.setItem("dv-session", "synthetic"),
  );
  await page.goto("/");
});

test("asking for inductive labels from Apply opens Codebook and preserves an unfinished goal", async ({
  page,
}) => {
  await chooseFile(
    page,
    "Upload uncoded transcripts",
    ["North", "South"].map((name) => ({
      name: name + ".txt",
      mimeType: "text/plain",
      buffer: Buffer.from("I use the library after class."),
    })),
  );
  const goal = "When do students visit the library?";
  await page.locator("#workflow-goal").fill(goal);
  await openInterviewStep(page, "apply");
  await expectStep(page, "iv-step-apply");
  await askFromSidebar(page, "Suggest inductive labels from all interviews.");
  await expectStep(page, "iv-step-codebook");
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("#iv-scope")).toHaveValue("all");
  await button(dialog, "Close").click();
  await openInterviewStep(page, "upload");
  await page.reload();
  await expectStep(page, "iv-step-upload");
  await expect(page.locator("#workflow-goal")).toHaveValue(goal);
  await button(page, "Continue to coding").click();
  await expectStep(page, "iv-step-codebook");
  await expect(page.locator(".workspace-goal")).toContainText(goal);
});

test("asking for missed coding from Upload opens Apply and browser history returns to Upload", async ({
  page,
}) => {
  const sources = ["North", "South"];
  const dataset = corpus(
    "Visits",
    sources.flatMap((source) => texts(source, ["I wait for a bus."])),
    sources,
  );
  dataset.coding = {
    mode: "deductive",
    book: [{ label: "Delay", definition: "An unplanned wait." }],
  };
  dataset.interviews = {
    section: "iv-step-upload",
    source: "North",
    done: [],
    established: true,
    method: "book",
  };
  const project = {
    ...fresh(),
    active: dataset.id,
    datasets: [dataset],
    views: [newView(dataset), newView(dataset)],
  };
  await chooseFile(page, "Open a saved project", {
    name: "visits.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await expectStep(page, "iv-step-upload");
  await askFromSidebar(
    page,
    "Could you check all interviews for missed labels, including passages you have already coded?",
  );
  await expectStep(page, "iv-step-apply");
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("#iv-scope")).toHaveValue("all");
  await button(dialog, "Close").click();
  await page.goBack();
  await expectStep(page, "iv-step-upload");
  await page.goForward();
  await expectStep(page, "iv-step-apply");
  await expect(page.locator(".iv-text .iv-chip")).toHaveCount(0);
});
