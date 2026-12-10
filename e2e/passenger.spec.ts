import { expect, test } from '@playwright/test';

test('explores the passenger journey and submits a local order', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /el cielo es/i })).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'output/playwright/passenger-home.png', fullPage: true });
  await page.getByRole('button', { name: /Explorar ahora/ }).click();
  await expect(page.getByRole('heading', { name: /historias para/i })).toBeVisible();
  await page.getByRole('button', { name: /Carta/ }).click();
  await page.getByRole('button', { name: 'Añadir Bowl mediterráneo' }).click();
  await page.getByRole('button', { name: /Pedido 1/ }).click();
  await expect(page.getByRole('heading', { name: 'Bowl mediterráneo' })).toBeVisible();
});
