import { expect, test } from "@playwright/test";
import { selectSurveyQuestions } from "./exploration-helpers.js";

for (const extra of [[], ["Port", "Plains"]])
  test(
    "chat resolves full survey counts and corrects an unknown group using " +
      (extra.length ? "a list" : "buttons"),
    async ({ page }) => {
      const calls = [];
      await page.addInitScript(() =>
        sessionStorage.setItem("dv-session", "test"),
      );
      await page.route("**/ask", async (route) => {
        calls.push(route.request().postDataJSON().context);
        return route.fulfill({
          json: {
            answer: JSON.stringify({
              action: "answer",
              readingChoices: { left: 0 },
              explanation: "999 students",
            }),
          },
        });
      });
      const button = (scope, name) =>
        scope.getByRole("button", { name, exact: true });
      await page.goto("/");
      const headers = [
        "Good lighting",
        "Easy access",
        "Useful maps",
        "Safe journeys",
        "Quick trips",
        "Travel should be affordable or free",
      ];
      const levels = ["Never", "Rarely", "Sometimes", "Often", "Always"],
        sites = ["East", "West", "North", "South", "Central", ...extra];
      const contents = [
        "StartDate,EndDate,Q1,Q2,Q3,Q4,Q5,Q6,Q7",
        ["Start Date", "End Date", ...headers, "Site"].join(","),
        ...sites.flatMap((site) =>
          levels.map((level) =>
            ["2026", "2026", ...headers.map(() => level), site].join(","),
          ),
        ),
      ];
      const chooser = page.waitForEvent("filechooser");
      await button(page, "Upload Qualtrics export").click();
      await (
        await chooser
      ).setFiles({
        name: "transport.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(contents.join("\n")),
      });
      await button(page, "Confirm and explore").click();
      await selectSurveyQuestions(page);
      await button(page, "Compare questions by group").click();
      for (const name of headers)
        await page.getByRole("checkbox", { name, exact: true }).check();
      await page.getByLabel("Compare by group").selectOption({ label: "Site" });
      await expect(page.locator("#graphic0 [data-pattern-row]")).toHaveCount(
        30 * sites.length,
      );
      await button(page, "Data bot").click();
      const bot = page.locator("#data-bot");
      for (const [text, expected] of [
        [
          "Could you tell me how many respondents in Central chose Always for “Travel should be affordable or free”?",
          /1 of 5.*chose.*Always/,
        ],
        [
          "Roughly what share of Central did not choose Always for the affordable question?",
          /4 of 5.*did not choose.*Always/,
        ],
      ]) {
        await bot.locator("#question").fill(text);
        await button(bot, "Send").click();
        const reply = bot.locator(".msg-assistant").last();
        await expect(reply).toContainText(expected);
        await expect(reply).not.toContainText("999");
        const context = calls.at(-1);
        expect(context.requestedOutput).toBe("count");
        expect(context.chartReadings[0].options[0]).toMatch(expected);
        expect(context.views[0].records).toBeUndefined();
      }
      await bot
        .locator("#question")
        .fill(
          "How many respondents in Elsewhere did not choose Always for the affordable question?",
        );
      await button(bot, "Send").click();
      const reply = bot.locator(".msg-assistant").last();
      await expect(reply).toContainText(
        "Which group should I use in place of “Elsewhere”?",
      );
      if (extra.length) {
        const choices = reply.getByRole("combobox", { name: "Choose a group" });
        await expect(choices.locator("option")).toHaveCount(sites.length + 1);
        await choices.selectOption({ label: "West" });
        await button(reply, "Use selection").click();
      } else {
        await expect(reply.getByRole("button")).toHaveCount(sites.length);
        await button(reply, "West").click();
      }
      await expect(reply).toContainText(/West.*4 of 5.*did not choose.*Always/);
      await expect(reply.getByRole("button")).toHaveCount(0);
      expect(calls).toHaveLength(2);
      await bot
        .locator("#question")
        .fill(
          "How many respondents in Elsewhere chose Always for the affordable question?",
        );
      await button(bot, "Send").click();
      await expect(reply.getByRole("button").first()).toBeVisible();
      await page.getByLabel("Compare by group").selectOption("");
      await expect(bot.locator('[data-act="count-choice"]')).toHaveCount(0);
    },
  );
