import { expect } from "@playwright/test";

export async function thumbnail(page, chart) {
  const image = page.locator(`[data-thumbnail="${chart}"] img`);
  await expect(image).toBeVisible();
  return image.evaluate((el) => {
    const xml = decodeURIComponent(el.src.slice(el.src.indexOf(",") + 1));
    const svg = new DOMParser().parseFromString(
      xml,
      "image/svg+xml",
    ).documentElement;
    return {
      frame: svg.getAttribute("viewBox"),
      bars: [...svg.querySelectorAll("rect")].map((r) =>
        Number(r.getAttribute("width")),
      ),
      fills: [...svg.querySelectorAll("rect")].map((r) =>
        r.getAttribute("fill"),
      ),
      dots: svg.querySelectorAll("circle").length,
      lines: svg.querySelectorAll("line").length,
      paths: svg.querySelectorAll("path").length,
      text: svg.textContent,
      values: [...svg.querySelectorAll("text")].map((n) => n.textContent),
    };
  });
}
