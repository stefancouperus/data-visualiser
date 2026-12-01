// Complete the student-facing introduction for tests that exercise later steps.
export async function enterResearchGoal(page) {
  const goal = page.locator(".goal-intro");
  await goal.waitFor();
  const manual = goal.locator('[data-act="goal-manual"]');
  if (await manual.isVisible()) await manual.click();
  await goal.locator('[data-act="continue-goal"]').click();
}

export async function selectSurveyQuestions(page) {
  const boxes = page.locator("[data-survey-field]:visible");
  await boxes.first().waitFor();
  for (const box of await boxes.all()) await box.check();
  await page.locator('[data-act="start-survey-visuals"]').click();
  // Start these downstream feature tests with one question in the live preview.
  const task = page.locator('[data-panel="0"] [data-key="task"]');
  if ((await task.count()) && (await task.inputValue()) !== "one")
    await task.selectOption("one");
}

export async function openSurveyImportSettings(page) {
  const summary = page.getByText("Import settings", { exact: true });
  if (!(await summary.isVisible()))
    await page
      .getByRole("button", { name: "Questions and roles", exact: true })
      .click();
  if (!(await summary.evaluate((node) => node.closest("details").open)))
    await summary.click();
}

// Select the same numbered navigation control a student would use.
export async function openInterviewStep(page, step) {
  const tabs = page.getByRole("navigation", { name: "Interview coding steps" });
  await tabs.locator('[data-target="iv-step-' + step + '"]').click();
}
