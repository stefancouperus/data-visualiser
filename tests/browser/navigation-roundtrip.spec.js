import { test, expect } from "@playwright/test";
import { makeTable } from "../../src/import.js";
import { fresh } from "../../src/project.js";
import { newView } from "../../src/analysis.js";
import { setQuestionRoles } from "../../src/open-answers.js";
import { backupContents } from "./backup-helpers.js";

const button = (page, name) => page.getByRole("button", { name, exact: true });

async function openProject(page, name) {
  const d = makeTable(
    [
      ["Open answer", "Campus"],
      ["I walk", "West"],
      ["I cycle", "East"],
    ],
    name,
  );
  setQuestionRoles(d.fields[0], ["open"]);
  const view = newView(d);
  d.surveyWorkspace = { stage: "visual", fields: d.fields.map((f) => f.id) };
  const project = {
    ...fresh(),
    name,
    confirmed: [d.id],
    active: d.id,
    datasets: [d],
    views: [view, structuredClone(view)],
  };
  const choose = page.waitForEvent("filechooser");
  await button(page, "Open a saved project").click();
  await (
    await choose
  ).setFiles({
    name: name + ".json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(page.locator("#graphic0")).toBeVisible();
  return d.id;
}

test("Back and Forward reopen the survey or its written answers and keep accepted coding", async ({
  page,
}) => {
  await page.goto("/");
  const survey = await openProject(page, "Travel choices");
  await button(page, "Read and code answers").click();
  const data = page.getByLabel("Current dataset");
  const writtenAnswers = await data.inputValue();
  expect(writtenAnswers).not.toBe(survey);
  await page
    .locator("#passlist")
    .getByLabel("Record 1", { exact: true })
    .check();
  await page.getByLabel("Code to apply").fill("Walking");
  await button(page, "Mark reviewed / apply code").click();
  if (await page.getByRole("dialog").isVisible())
    await button(page, "Close").click();
  await page.goBack();
  await expect(data).toHaveValue(survey);
  await page.goForward();
  await expect(data).toHaveValue(writtenAnswers);
  await data.selectOption(survey);
  await button(page, "Read and code answers").click();
  await expect(page.locator("#passlist .excerpt").first()).toContainText(
    "Walking",
  );
});

test("Back from a different project reopens the earlier named figure and its correct dataset", async ({
  page,
}) => {
  await page.goto("/");
  const first = await openProject(page, "Morning journeys");
  await button(page, "Fine-tune this figure").click();
  await button(page, "Save visual").click();
  await page.getByLabel("Visual name").fill("Morning figure");
  await button(page, "Save to project").click();
  await button(page, "Save and export").click();
  await button(page, "Open visual").click();
  await expect(
    page.getByText("Morning figure", { exact: true }).first(),
  ).toBeVisible();
  await button(page, "Home").click();
  await openProject(page, "Evening journeys");
  await page.goBack();
  await expect(page.locator(".recent-project")).toHaveCount(2);
  await page.goBack();
  await expect(
    page.getByRole("heading", { name: "Fine-tune your figure" }),
  ).toBeVisible();
  await expect(
    page.getByText("Morning figure", { exact: true }).first(),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => history.state.dataset))
    .toBe(first);
});

test("Back keeps an edited form open and preserves the existing Forward destination", async ({
  page,
}) => {
  await page.goto("/");
  await openProject(page, "Routes");
  await button(page, "Fine-tune this figure").click();
  await button(page, "Save and export").click();
  await page.goBack();
  await button(page, "Save visual").click();
  await page.getByLabel("Visual name").fill("Walking on campus");
  const canLeave = () =>
    page.evaluate(() =>
      window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
    );
  expect(await canLeave()).toBe(false);
  await page.goBack();
  await expect(page.getByLabel("Visual name")).toHaveValue("Walking on campus");
  await expect.poll(() => page.evaluate(() => history.state.step)).toBe(3);
  await button(page, "Save to project").click();
  await expect(page.getByRole("dialog")).toBeHidden();
  expect(await canLeave()).toBe(true);
  await page.goForward();
  await expect(
    page.getByRole("heading", { name: "Save and export", exact: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByText("Walking on campus", { exact: true }),
  ).toBeVisible();
  await page.goBack();
  await button(page, "Edit visual").click();
  expect(await canLeave()).toBe(true);
  const title = page.getByRole("dialog").getByLabel("Figure title");
  const original = await title.inputValue();
  await title.fill("Walking routes by time of day");
  expect(await canLeave()).toBe(false);
  await title.fill(original);
  expect(await canLeave()).toBe(true);
});

test("unfinished goal and chat drafts resume on this device and stay private to their project", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("dv-session", "test"));
  await page.goto("/");
  await openProject(page, "Morning journeys");
  await button(page, "Data bot").click();
  const goal = "Do travellers in the west walk more?";
  const question = "Which journeys should I compare?";
  await page.locator("#puzzle-field").fill(goal);
  await page.locator("#question").fill(question);
  await button(page, "Home").click();
  await openProject(page, "Evening journeys");
  await button(page, "Data bot").click();
  await expect(page.locator("#puzzle-field")).toHaveValue("");
  await expect(page.locator("#question")).toHaveValue("");
  await button(page, "Home").click();
  await expect(page.locator(".recent-project")).toHaveCount(2);
  await page.reload();
  await page
    .locator(".recent-project")
    .filter({ hasText: "Morning journeys" })
    .getByRole("button", { name: "Resume project", exact: true })
    .click();
  await button(page, "Data bot").click();
  await expect(page.locator("#puzzle-field")).toHaveValue(goal);
  await expect(page.locator("#question")).toHaveValue(question);
  await expect(page.locator(".chatlog")).not.toContainText(question);
  await button(page.locator("#data-bot"), "Close").click();
  await button(page, "Save and export").click();
  const download = page.waitForEvent("download");
  await button(page, "Download project with data").click();
  const chunks = [];
  for await (const chunk of await (await download).createReadStream())
    chunks.push(chunk);
  const portable = backupContents(Buffer.concat(chunks));
  expect(JSON.stringify(portable)).not.toContain(goal);
  expect(JSON.stringify(portable)).not.toContain(question);
});
