import { expect, test } from "@playwright/test";

test("mostra a página inicial sem overflow móvel ou desktop", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("/");

  await expect(page).toHaveTitle("Gestor de Futebol");
  await expect(page.getByRole("main")).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 1, name: "Gestor de Futebol" })
  ).toBeVisible();
  await expect(page.getByText("Esta é a estrutura inicial do projeto.")).toBeVisible();

  const pageWidth = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(pageWidth).toBe(0);

  await page.setViewportSize({ width: 1440, height: 900 });
  const desktopPageWidth = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(desktopPageWidth).toBe(0);
});
