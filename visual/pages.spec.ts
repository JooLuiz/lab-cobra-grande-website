import { expect, test } from "@playwright/test";
import { ptBR } from "../src/i18n/locales/pt-BR";

const ROUTES = [
  { path: "/", slug: "home", title: ptBR.pages.home.title },
  { path: "/classes", slug: "classes", title: ptBR.pages.classes.title },
  { path: "/events", slug: "events", title: ptBR.pages.events.title },
  { path: "/library", slug: "library", title: ptBR.pages.library.title },
  { path: "/admin", slug: "admin", title: ptBR.pages.admin.title },
  {
    path: "/rota-inexistente",
    slug: "not-found",
    title: ptBR.pages.notFound.title,
  },
] as const;

const DESKTOP_WIDTH = 1280;

for (const route of ROUTES) {
  test(route.slug, async ({ page }) => {
    await page.goto(route.path);

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      route.title,
    );
    expect(await page.evaluate(() => document.documentElement.lang)).toBe(
      "pt-BR",
    );

    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);

    await expect(page.locator("header")).toBeVisible();
    await expect(page.locator("main")).toBeVisible();
    await expect(page.locator("footer")).toBeVisible();

    const viewport = page.viewportSize();
    if (!viewport) throw new Error("Viewport size is not set");

    const links = await page.getByRole("navigation").getByRole("link").all();
    expect(links).toHaveLength(4);
    const rows = new Set<number>();
    for (const link of links) {
      const box = await link.boundingBox();
      if (!box) throw new Error("Nav link is not rendered");
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      rows.add(Math.round(box.y));
    }
    if (viewport.width === DESKTOP_WIDTH) expect(rows.size).toBe(1);

    await page.screenshot({
      path: `visual-results/${route.slug}-${viewport.width}.png`,
      fullPage: true,
    });
  });
}
