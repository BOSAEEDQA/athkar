import { test, expect } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';

async function startFixture() {
  const state = { release: 0, failAsset: false, failWorker: false };
  const root = path.resolve('dist');
  const originalWorker = await fs.readFile(path.join(root, 'sw.js'), 'utf8');
  const server = http.createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url, 'http://localhost').pathname.replace(/^\/athkar\//, '');
      const file = path.resolve(root, pathname || 'index.html');
      if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
      if ((state.failAsset && file.endsWith('.ttf')) || (state.failWorker && file.endsWith('/sw.js'))) { res.writeHead(503).end('Interrupted download'); return; }
      const body = file.endsWith('/sw.js') && state.release > 0 ? originalWorker.replace(/const VERSION = "[^"]+";/, `const VERSION = "update-test-${state.release}";`) : await fs.readFile(file);
      const type = file.endsWith('.js') ? 'application/javascript' : file.endsWith('.html') ? 'text/html; charset=utf-8' : file.endsWith('.webmanifest') ? 'application/manifest+json' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      res.end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/athkar/`;
  return { state, url, close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }) };
}

test('a failed update preserves the offline release, and activating a complete update keeps all data', async ({ page, context }) => {
  const fixture = await startFixture();
  const button = name => page.getByRole('button', { name, exact: true });
  try {
    await page.goto(fixture.url);
    await expect(page.getByText('جاهز للاستخدام بدون نت', { exact: true })).toBeVisible();
    await button('الإعدادات').click();
    await page.getByRole('switch', { name: 'الانتقال التلقائي بعد إتمام الذكر' }).uncheck();
    await button('تم').click();
    await button('ابدأ القراءة').first().click();
    await button('أتممت القراءة، 0 من 1').click();
    await button('العودة').click();
    await button('إضافة ذكر جديد').click();
    await page.getByRole('textbox', { name: 'نص الذكر الجديد' }).fill('سبحان الله');
    await page.getByRole('textbox', { name: 'هدف العدّاد' }).fill('33');
    await button('حفظ وبدء العدّ').click();
    await button('إضافة تكرار للذكر، العدد الحالي 0، الهدف 33').click();
    await button('إضافة للمفضلة').click();
    await button('العودة').click();
    const before = await page.evaluate(() => localStorage.getItem('athkar-offline-state-v1'));

    fixture.state.release = 1; fixture.state.failAsset = true;
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      await new Promise(async (resolve, reject) => {
        registration.addEventListener('updatefound', () => {
          const worker = registration.installing;
          worker.addEventListener('statechange', () => { if (worker.state === 'redundant') resolve(); });
        }, { once: true });
        try { await registration.update(); } catch (error) { reject(error); }
      });
    });
    await expect(page.getByText('جاهز للاستخدام بدون نت', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('athkar-offline-state-v1'))).toBe(before);
    expect(await page.evaluate(() => caches.keys())).not.toContain('athkar-offline:/athkar/:update-test-1');
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText('جاهز للاستخدام بدون نت', { exact: true })).toBeVisible();
    await expect(page.getByText('العدد المحفوظ: 1', { exact: true })).toBeVisible();

    fixture.state.failAsset = false; fixture.state.release = 2;
    await context.setOffline(false);
    await expect(button('تحديث التطبيق')).toBeVisible({ timeout: 15000 });
    await button('تحديث التطبيق').click();
    await expect(page.getByText('جاهز للاستخدام بدون نت', { exact: true })).toBeVisible();
    await expect(button('تحديث التطبيق')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('athkar-offline-state-v1'))).toBe(before);
    expect(await page.evaluate(() => caches.keys())).toContain('athkar-offline:/athkar/:update-test-2');
    await context.setOffline(true);
    await page.reload();
    await button('فتح العدّاد').click();
    await expect(button('إضافة تكرار للذكر، العدد الحالي 1، الهدف 33')).toBeVisible();
    await expect(button('إزالة من المفضلة')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('athkar-offline-state-v1'))).toBe(before);
  } finally {
    await context.setOffline(false);
    await fixture.close();
  }
});

for (const failure of ['failWorker', 'failAsset']) {
  test(`an interrupted first download (${failure}) recovers on reconnect`, async ({ page, context }) => {
    const fixture = await startFixture();
    fixture.state[failure] = true;
    try {
      await page.goto(fixture.url);
      await expect(page.getByText('لم يكتمل التحميل بدون نت', { exact: true })).toBeVisible();
      await context.setOffline(true);
      fixture.state[failure] = false;
      await context.setOffline(false);
      await expect(page.getByText('جاهز للاستخدام بدون نت', { exact: true })).toBeVisible({ timeout: 15000 });
      await context.setOffline(true);
      await page.reload();
      await expect(page.getByText('جاهز للاستخدام بدون نت', { exact: true })).toBeVisible();
    } finally {
      await context.setOffline(false);
      await fixture.close();
    }
  });
}
