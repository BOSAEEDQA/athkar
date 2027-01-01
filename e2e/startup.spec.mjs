import { test, expect } from '@playwright/test';
import { initialState } from '../src/core.mjs';

test('startup and saved counters remain usable while all custom font downloads are pending', async ({ page, context }) => {
  const saved = initialState();
  saved.customCounters = { selected: 'saved', entries: [{ id: 'saved', text: 'سبحان الله', count: 5, goal: 33, favorite: true }] };
  await page.addInitScript(saved => {
    if (!localStorage.getItem('athkar-offline-state-v1')) localStorage.setItem('athkar-offline-state-v1', JSON.stringify(saved));
  }, saved);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  let release;
  const pendingFonts = new Promise(resolve => { release = resolve; });
  await page.route('**/*.ttf', async route => { await pendingFonts; await route.continue(); });
  try {
    await page.goto('./', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('أذكارك اليومية', { exact: true })).toBeVisible({ timeout: 2000 });
    await expect(page.getByRole('button', { name: 'الإعدادات', exact: true }).locator('svg')).toBeVisible();
    expect(await page.evaluate(() => [...document.fonts].some(font => font.status === 'loading'))).toBe(true);
    await page.getByRole('button', { name: 'فتح العدّاد', exact: true }).click();
    await page.getByRole('button', { name: 'إضافة تكرار للذكر، العدد الحالي 5، الهدف 33', exact: true }).click();
    release();
    await page.waitForFunction(() => [...document.fonts].filter(font => ['Cairo', 'CairoBold'].includes(font.family)).length === 2 && [...document.fonts].every(font => font.status === 'loaded'));
    await expect(page.getByRole('button', { name: 'إضافة تكرار للذكر، العدد الحالي 6، الهدف 33', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'إزالة من المفضلة', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'العودة', exact: true }).click();
    await expect(page.getByText('جاهز للاستخدام بدون نت', { exact: true })).toBeVisible();
    await context.setOffline(true);
    await page.reload();
    await page.getByRole('button', { name: 'فتح العدّاد', exact: true }).click();
    await expect(page.getByRole('button', { name: 'إضافة تكرار للذكر، العدد الحالي 6، الهدف 33', exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  } finally { release(); }
});

test('failed text fonts do not block reading or vector icons', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*.ttf', route => route.fulfill({ status: 503, body: 'font download unavailable' }));
  await page.goto('./', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('أذكارك اليومية', { exact: true })).toBeVisible({ timeout: 2000 });
  await expect(page.getByRole('button', { name: 'الإعدادات', exact: true }).locator('svg')).toBeVisible();
  await page.getByRole('button', { name: 'ابدأ القراءة', exact: true }).first().click();
  await page.getByRole('button', { name: 'أتممت القراءة، 0 من 1', exact: true }).click();
  await expect(page.getByRole('button', { name: 'تسجيل تكرار، 0 من 3', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
