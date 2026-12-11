import { expect, test } from '@playwright/test';

test('usa el modo oscuro por defecto y conserva el tema en cabina y consolas', async ({ context, page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');

  const crew = await context.newPage();
  await crew.goto('/crew/');
  await expect(crew.locator('html')).toHaveCSS('color-scheme', 'dark');

  await page.getByRole('button', { name: 'Ajustes' }).click();
  await page.getByLabel('Tema', { exact: true }).selectOption('light');
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'light');
  await expect(crew.locator('html')).toHaveCSS('color-scheme', 'light');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Hola, Ana.' })).toBeVisible();
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'light');

  const admin = await context.newPage();
  await admin.goto('/admin/');
  await expect(admin.locator('html')).toHaveCSS('color-scheme', 'light');
  await admin.getByRole('button', { name: 'Oscuro', exact: true }).click();
  await expect(admin.locator('html')).toHaveCSS('color-scheme', 'dark');
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
});

test('registra pedidos y asistencia y completa el servicio desde tripulación', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Hola, Ana.', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Reikiavik', exact: true })).toBeVisible();
  await page.getByRole('navigation', { name: 'Cabina' }).getByRole('link', { name: 'Carta', exact: true }).click();
  await page.getByRole('button', { name: 'Añadir Bowl mediterráneo' }).click();
  await page.getByRole('button', { name: 'Pedido 1' }).click();
  await page.getByRole('button', { name: 'Enviar pedido' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Pedido registrado' })).toBeVisible();

  await page.getByRole('button', { name: 'Solicitar ayuda' }).click();
  await page.getByRole('button', { name: 'Solicitar asistencia' }).click();
  await expect(page.getByRole('dialog')).toContainText('La solicitud está registrada');
  await page.keyboard.press('Escape');

  const crew = await context.newPage();
  await crew.goto('/crew/');
  await expect(crew.getByRole('heading', { name: 'Servicio de cabina' })).toBeVisible();
  const order = crew.getByRole('article').filter({ hasText: 'Bowl mediterráneo' }).filter({ has: crew.getByRole('button', { name: 'Aceptar pedido' }) }).first();
  await order.getByRole('button', { name: 'Aceptar pedido' }).click();
  await crew.getByRole('button', { name: 'Entregar pedido' }).first().click();
  await crew.getByRole('button', { name: 'Atender solicitud' }).first().click();
  await crew.getByRole('button', { name: 'Resolver solicitud' }).first().click();
  await crew.getByRole('button', { name: 'Historial' }).click();
  await expect(crew.getByText('Entregado', { exact: true }).first()).toBeVisible();
  await expect(crew.getByText('Resuelta', { exact: true }).first()).toBeVisible();
});

test('conserva un pedido offline y lo confirma tras recargar la PWA', async ({ page, context }) => {
  await page.goto('/menu');
  await page.getByRole('button', { name: 'Añadir Focaccia de pesto' }).click();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), { timeout: 15000 });
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Pedido 1' }).click();
  await page.getByRole('button', { name: 'Enviar pedido' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Pedido pendiente de envío' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Carta a bordo' })).toBeVisible();
  await page.getByRole('button', { name: 'Actividad' }).click();
  await expect(page.getByRole('dialog').getByText('Pedido · Pendiente de envío')).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByRole('dialog').getByText('Cola vacía')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Actualizar' }).click();
  await expect(page.getByRole('dialog').getByText(/€.*Pendiente/).first()).toBeVisible();
});

test('publica un producto desde administración y lo muestra a pasajeros', async ({ page, context }) => {
  const product = 'Té de prueba ' + crypto.randomUUID().slice(0, 8);
  await page.goto('/admin/');
  await page.getByRole('button', { name: 'Carta', exact: true }).click();
  await page.getByRole('button', { name: 'Crear registro' }).click();
  await page.getByLabel('Identificador').fill('tea-' + crypto.randomUUID());
  await page.getByLabel('Nombre').fill(product);
  await page.getByLabel('Descripción').fill('Infusión de hierbas');
  await page.getByLabel('Precio en euros').fill('2');
  await page.getByLabel('Categoría').selectOption('Bebidas');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('status')).toContainText('Cambios guardados');
  const passenger = await context.newPage();
  await passenger.goto('/menu');
  await expect(passenger.getByRole('heading', { name: product })).toBeVisible();
});

test('carga MapLibre, alterna el globo, avanza la telemetría y consulta Aether en inglés', async ({ page }) => {
  await page.goto('/flight');
  await expect(page.getByText('NASA Earth Observatory · Natural Earth', { exact: true })).toBeVisible({ timeout: 18000 });
  await expect(page.getByRole('button', { name: 'Globo 3D' })).toBeVisible({ timeout: 18000 });
  await page.getByRole('button', { name: 'Globo 3D' }).click();
  await expect(page.getByRole('button', { name: 'Plano 2D' })).toBeVisible();
  const position = page.locator('.telemetry-grid article').filter({ hasText: 'POSICIÓN' }).locator('strong');
  const previous = await position.textContent();
  await page.getByRole('button', { name: 'Avanzar simulador' }).click();
  await expect(position).not.toHaveText(previous ?? '');
  await page.getByRole('button', { name: 'Ajustes' }).click();
  await page.getByLabel('Idioma').selectOption('EN');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Your flight' })).toBeVisible();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: 'Arrival time' }).click();
  await expect(page.getByRole('log')).toContainText('Demo mode');
  await page.getByRole('link', { name: 'Watch films', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Big Buck Bunny' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tears of Steel' })).toBeVisible();
});
