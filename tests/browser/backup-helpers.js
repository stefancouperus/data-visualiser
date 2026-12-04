import { expect } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";

export function backupContents(bytes) {
  const files = unzipSync(bytes);
  expect(Object.keys(files)).toContain("project.json");
  const word = Object.keys(files).find((file) => file.endsWith(".docx"));
  expect(word).toBeTruthy();
  expect(unzipSync(files[word])["word/document.xml"]).toBeTruthy();
  return JSON.parse(strFromU8(files["project.json"]));
}

export async function chooseProjectFile(page) {
  const disclosure = page.locator("#project-drop");
  if (!(await disclosure.evaluate((element) => element.open)))
    await disclosure.getByText("Open a saved project", { exact: true }).click();
  await disclosure.getByRole("button", { name: "Choose project file" }).click();
}

export async function openBackup(page, buffer) {
  const chooser = page.waitForEvent("filechooser");
  await chooseProjectFile(page);
  await (
    await chooser
  ).setFiles({ name: "backup.zip", mimeType: "application/zip", buffer });
}
