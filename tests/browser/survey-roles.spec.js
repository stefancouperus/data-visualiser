import { test, expect } from "@playwright/test";

test("a student can identify and edit a question's role before choosing it, without losing their place", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("dv-session", "test"));
  await page.goto("/");
  const question =
    "Which way of receiving updates would you usually prefer when there are several available?";
  const headers = [
    ...Array.from({ length: 12 }, (_, i) => "Journey " + (i + 1)),
    question,
  ];
  const csv = [headers, headers.map(() => "Bus"), headers.map(() => "Rail")]
    .map((row) => row.join(","))
    .join("\n");
  const picker = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Upload Qualtrics export" }).click();
  await (
    await picker
  ).setFiles({
    name: "travel.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page
    .getByRole("button", { name: "Confirm and explore", exact: true })
    .click();
  await page.locator('[data-act="continue-goal"]').click();

  const search = page.getByLabel("Find a question");
  const checkbox = page.getByRole("checkbox", { name: question });
  const editor = page.getByRole("button", { name: "Set role for " + question });
  const preview = page.getByRole("button", { name: "Preview charts" });
  await search.fill("updates");
  await expect(editor).toHaveText("Choose role");
  await editor.click();
  const grouping = page.getByRole("checkbox", { name: /Grouping/ });
  await expect(grouping).toHaveAccessibleName(
    /Compare people who gave different answers/,
  );
  await grouping.check();
  await page.getByRole("button", { name: "Save roles" }).click();
  await expect(search).toHaveValue("updates");
  await expect(editor).toHaveAccessibleDescription("Grouping");
  await expect(page.locator("[data-survey-row]:visible")).toHaveCount(1);
  await expect(checkbox).not.toBeChecked();
  await expect(preview).toBeDisabled();
  await checkbox.check();
  await checkbox.uncheck();
  await expect(editor).toBeVisible();
  await checkbox.check();
  await expect(preview).toBeEnabled();
  await page.getByLabel("Filter by role").selectOption("grouping");
  await editor.click();
  await grouping.uncheck();
  await page.getByRole("button", { name: "Save roles" }).click();
  await expect(search).toHaveValue("updates");
  // Clearing the last assigned role also removes the now-empty role filter.
  await expect(editor).toHaveText("Choose role");
  await expect(checkbox).toBeChecked();
});
