import { expect, test, type Browser, type Page } from '@playwright/test';

test.use({ launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } });

async function openSeat(browser: Browser, baseURL: string, seat: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, permissions: ['camera', 'microphone'] });
  await context.addInitScript((number) => {
    sessionStorage.setItem('openife.demo.seat', number);
    const media = navigator.mediaDevices;
    if (!media) return;
    const capture = media.getUserMedia.bind(media);
    media.getUserMedia = (constraints) => {
      document.documentElement.setAttribute('data-media-request', constraints?.video ? 'video' : 'audio');
      return capture(constraints);
    };
  }, seat);
  const page = await context.newPage();
  await page.goto('/connect');
  await expect(page.getByRole('button', { name: 'Invitar al chat' })).toBeEnabled();
  return page;
}

test('requires consent and sends bidirectional WebRTC seat messages', async ({ browser, baseURL }) => {
  const [origin, recipient] = await Promise.all([
    openSeat(browser, baseURL!, '21A'),
    openSeat(browser, baseURL!, '21B'),
  ]);
  try {
    await origin.getByLabel('Asiento de destino').fill('21B');
    await origin.getByRole('button', { name: 'Invitar al chat' }).click();
    await expect(recipient.getByLabel('Mensaje', { exact: true })).toHaveCount(0);
    await recipient.getByRole('button', { name: 'Rechazar' }).click();
    await expect(origin.getByRole('alert')).toHaveText('El otro asiento ha rechazado la invitación.');

    await origin.getByRole('button', { name: 'Invitar al chat' }).click();
    await recipient.getByRole('button', { name: 'Aceptar' }).click();
    await origin.getByLabel('Mensaje', { exact: true }).fill('Saludos desde 21A');
    await origin.getByRole('button', { name: 'Enviar mensaje' }).click();
    await expect(recipient.getByRole('log')).toContainText('Saludos desde 21A');

    await recipient.getByLabel('Mensaje', { exact: true }).fill('Recibido desde 21B');
    await recipient.getByRole('button', { name: 'Enviar mensaje' }).click();
    await expect(origin.getByRole('log')).toContainText('Recibido desde 21B');

    await origin.getByRole('button', { name: 'Finalizar' }).click();
    await expect(recipient.getByRole('alert')).toHaveText('La conversación ha terminado.');
    await expect(recipient.getByRole('log')).toHaveCount(0);
  } finally {
    await Promise.all([origin.context().close(), recipient.context().close()]);
  }
});

test('requests audiovisual devices only after consent and exchanges real streams', async ({ browser, baseURL }) => {
  const [origin, recipient] = await Promise.all([
    openSeat(browser, baseURL!, '22A'),
    openSeat(browser, baseURL!, '22B'),
  ]);
  try {
    await origin.getByLabel('Asiento de destino').fill('22B');
    await origin.getByRole('button', { name: 'Videollamada' }).click();
    await expect(recipient.getByRole('button', { name: 'Aceptar' })).toBeVisible();
    await expect(origin.locator('[data-media-request]')).toHaveCount(0);
    await expect(recipient.locator('[data-media-request]')).toHaveCount(0);

    await recipient.getByRole('button', { name: 'Aceptar' }).click();
    for (const seat of [origin, recipient]) {
      await expect(seat.locator('html')).toHaveAttribute('data-media-request', 'video');
      const remote = seat.getByLabel('Vídeo del otro asiento');
      await expect.poll(() => remote.evaluate((element) => {
        return element instanceof HTMLVideoElement && element.srcObject instanceof MediaStream
          ? element.srcObject.getTracks().map((track) => track.kind).sort()
          : [];
      })).toEqual(['audio', 'video']);
    }

    await recipient.getByRole('button', { name: 'Silenciar micrófono' }).click();
    await expect(recipient.getByRole('button', { name: 'Activar micrófono' })).toHaveAttribute('aria-pressed', 'true');
    await recipient.getByRole('button', { name: 'Finalizar' }).click();
    await expect(origin.getByRole('alert')).toHaveText('La conversación ha terminado.');
    await expect(origin.getByLabel('Vista previa de tu cámara')).toHaveCount(0);
  } finally {
    await Promise.all([origin.context().close(), recipient.context().close()]);
  }
});
