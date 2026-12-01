import { test, expect } from '@playwright/test';

// Capturas del kit armado y de resultados en vivo, para la revisión visual (DISENO.md, ronda 5).
for (const ancho of [375, 1440]) {
  test(`kit del Taller y resultados de la Bodega a ${ancho} px`, async ({ page }, info) => {
    test.skip(info.project.name !== 'escritorio');
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.goto('/workshop');
    await page.getByLabel(/Your project, in a sentence or two/).fill('a pirate videogame in pixel art, with a map of islands');
    await page.getByRole('button', { name: 'Pack my kit' }).click();
    const kit = page.getByRole('article', { name: 'Field-trip kit' });
    await expect(kit).toBeVisible({ timeout: 30000 });
    await kit.screenshot({ path: `evidencia/capturas/kit-taller-${ancho}.png` });

    await page.goto('/warehouse');
    await page.getByLabel(/What are you looking for/).fill('lighthouse');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.locator('.etiqueta-inventario').first()).toBeVisible({ timeout: 30000 });
    await page.locator('section[aria-labelledby="buscar"]').screenshot({ path: `evidencia/capturas/bodega-resultados-${ancho}.png` });
  });
}
