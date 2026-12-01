import { expect, test } from "@playwright/test";
const action = (page, name) => page.getByRole("button", { name, exact: true });

test("a student can revisit the variable shortlist, choose a data preview, and fine-tune it without opening a second figure", async ({
  page,
}) => {
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await action(page, "Upload Qualtrics export").click();
  await (
    await chooser
  ).setFiles({
    name: "fieldwork.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "StartDate,EndDate,Q1,Q2,Q3\nStart Date,End Date,Preferred season,Travel method,Additional remark\n2026,2026,Winter,Train,None\n2026,2026,Summer,Bike,Later\n2026,2026,Summer,Bike,None",
    ),
  });
  await action(page, "Confirm and explore").click();
  await action(page, "Continue without the bot").click();
  await page.locator('[data-act="continue-goal"]').click();
  await page
    .getByRole("checkbox", { name: "Preferred season", exact: true })
    .check();
  await action(page, "Preview charts").click();
  const gallery = page.getByRole("group", { name: "Chart previews" });
  await expect(gallery.locator("img").first()).toBeVisible();
  await expect(page.locator("#graphic0")).toContainText("Summer");
  await expect(page.locator('[data-key="x"] option')).toHaveText([
    "Preferred season",
  ]);
  await action(gallery, "Dot plot").click();
  await expect(action(gallery, "Dot plot")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator('[data-act="editfigure"]')).toHaveCount(0);
  await page.locator('[data-act="finish-survey-figure"]').click();
  await expect(
    page.getByRole("heading", { name: "Fine-tune your figure" }),
  ).toBeVisible();
  await expect(page.locator("#graphic1")).toHaveCount(0);
  await expect(page.locator('[data-key="x"]')).toHaveCount(0);
  await action(page, "Change questions").click();
  await expect(
    page.getByRole("checkbox", { name: "Travel method", exact: true }),
  ).not.toBeChecked();
  await page.goBack();
  await expect(
    page.getByRole("heading", { name: "Fine-tune your figure" }),
  ).toBeVisible();
  await action(page, "Back to previews").click();
  await expect(action(gallery, "Dot plot")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await action(page, "Change questions").click();
  await page
    .getByRole("checkbox", { name: "Preferred season", exact: true })
    .uncheck();
  await page
    .getByRole("checkbox", { name: "Travel method", exact: true })
    .check();
  await action(page, "Preview charts").click();
  await expect(page.locator("#graphic0")).toContainText("Train");
  await expect(page.locator("#graphic0")).not.toContainText("Summer");
  await expect(page.locator('[data-key="x"] option')).toHaveText([
    "Travel method",
  ]);
  await page.locator('[data-act="finish-survey-figure"]').click();
  await action(page, "Compare two views").click();
  await expect(page.locator("#graphic1 svg")).toBeVisible();
  await page.goBack();
  await expect(page.locator("#graphic1")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Fine-tune your figure" }),
  ).toBeVisible();
  await expect(action(page, "Edit visual")).toBeVisible();
  await expect(page.locator("#graphic0")).toContainText("Train");
});
