// Complete the student-facing introduction for tests that exercise later steps.
export async function enterResearchGoal(page) {
  const goal = page.locator(".goal-intro");
  await goal.waitFor();
  const manual = goal.locator('[data-act="goal-manual"]');
  if (await manual.isVisible()) await manual.click();
  await goal.locator('[data-act="continue-goal"]').click();
}

export async function selectSurveyQuestions(page) {
  await enterResearchGoal(page);
  await chooseAllSurveyQuestions(page);
}

export async function chooseAllSurveyQuestions(page) {
  for (const box of await page.locator("[data-survey-field]:visible").all())
    await box.check();
  await page.locator('[data-act="start-survey-visuals"]').click();
  // The original feature tests exercise one live view before choosing a comparison.
  await page.locator('[data-act="editselection"]').first().click();
  const settings = page.locator('details[data-chart-options="0"]');
  await settings.locator("summary").first().click();
  await settings.getByLabel("Update the visual as I select").check();
  await settings.locator("summary").first().click();
  const task = page.locator('[data-panel="0"] [data-key="task"]');
  if ((await task.count()) && (await task.inputValue()) !== "one")
    await task.selectOption("one");
}
