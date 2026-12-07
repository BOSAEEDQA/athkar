import { test, expect } from '@playwright/test';
import { initialState, dayKey, sessionKey } from '../src/core.mjs';

const storageKey = 'athkar-offline-state-v1';
const button = (page, name) => page.getByRole('button', { name, exact: true });
const ready = page => expect(page.getByText('جاهز للاستخدام بدون نت', { exact: true })).toBeVisible();
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey);

test('manual reading, undo, saved position, sources and prayer times work after an offline reload', async ({ page, context }) => {
  await page.goto('./');
  await ready(page);
  await button(page, 'الإعدادات').click();
  await page.getByRole('switch', { name: 'الانتقال التلقائي بعد إتمام الذكر' }).uncheck();
  await button(page, 'تم').click();
  await button(page, 'ابدأ القراءة').first().click();
  await button(page, 'أتممت القراءة، 0 من 1').click();
  await expect(button(page, 'أتممت القراءة، 1 من 1')).toBeDisabled();
  await button(page, 'الذكر التالي').click();
  await button(page, 'تسجيل تكرار، 0 من 3').click();
  await button(page, 'الذكر السابق').click();
  await expect(button(page, 'أتممت القراءة، 1 من 1')).toBeDisabled();
  await button(page, 'الذكر التالي').click();
  await expect(button(page, 'تسجيل تكرار، 1 من 3')).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await ready(page);
  await expect(page.getByText('أنت الآن بدون إنترنت', { exact: true })).toBeVisible();
  await button(page, 'أكمل القراءة').click();
  await expect(button(page, 'تسجيل تكرار، 1 من 3')).toBeVisible();
  await button(page, '↶ تراجع').click();
  await expect(button(page, 'تسجيل تكرار، 0 من 3')).toBeVisible();
  await button(page, 'مصدر الذكر').click();
  await expect(page.getByText('هذا المرجع المختصر محفوظ بدون نت. فتح الموقع الخارجي يحتاج اتصالًا.')).toBeVisible();
  await expect(button(page, 'عرض المرجع في إسلام ويب')).toBeDisabled();
  await button(page, 'إغلاق').click();
  await button(page, 'العودة').click();
  await button(page, 'جميع المواقيت والتحكم').click();
  await expect(button(page, 'إعدادات صلاة الفجر')).toBeVisible();
  await expect(button(page, 'إعدادات صلاة العشاء')).toBeVisible();
  expect((await saved(page)).settings.autoAdvance).toBe(false);
});

test('goals, favorites and exact counts survive an offline cold open and editing a goal', async ({ page, context }) => {
  await page.goto('./');
  await ready(page);
  await button(page, 'إضافة ذكر جديد').click();
  await page.getByRole('textbox', { name: 'نص الذكر الجديد' }).fill('سبحان الله');
  await page.getByRole('textbox', { name: 'هدف العدّاد' }).fill('٢');
  await button(page, 'حفظ وبدء العدّ').click();
  for (let count = 0; count < 3; count++) await button(page, `إضافة تكرار للذكر، العدد الحالي ${count}، الهدف 2`).click();
  await expect(page.getByText('أتممت الهدف · 2 تكرارًا')).toBeVisible();
  await button(page, 'إضافة للمفضلة').click();
  await button(page, 'خيارات العدّاد').click();
  await button(page, 'تعديل الذكر والهدف').click();
  await page.getByRole('textbox', { name: 'هدف العدّاد' }).fill('١٠٠');
  await button(page, 'حفظ وبدء العدّ').click();
  await expect(button(page, 'إضافة تكرار للذكر، العدد الحالي 3، الهدف 100')).toBeVisible();
  const before = await saved(page);
  const url = page.url();
  await context.setOffline(true);
  await page.close();
  const reopened = await context.newPage();
  await reopened.goto(url);
  await ready(reopened);
  await button(reopened, 'فتح العدّاد').click();
  await expect(button(reopened, 'إضافة تكرار للذكر، العدد الحالي 3، الهدف 100')).toBeVisible();
  await expect(button(reopened, 'إزالة من المفضلة')).toBeVisible();
  expect(await saved(reopened)).toEqual(before);
});

test('older saved data keeps its counts, reading position, preferences and defaults', async ({ page }) => {
  const old = initialState();
  delete old.settings.autoAdvance;
  old.settings.fontSize = 34;
  old.customCounters = { entries: [{ id: 'legacy', text: 'الحمد لله', count: 1250 }], selected: 'legacy' };
  const key = sessionKey('morning', dayKey(new Date(), 'Asia/Qatar'));
  old.sessions[key] = { counts: { 'ayat-kursi': 1, ikhlas: 2 }, selected: 'ikhlas', history: ['ayat-kursi', 'ikhlas', 'ikhlas'] };
  await page.addInitScript(({ storageKey, old }) => {
    if (!localStorage.getItem(storageKey)) localStorage.setItem(storageKey, JSON.stringify(old));
  }, { storageKey, old });
  await page.goto('./');
  await ready(page);
  await button(page, 'أكمل القراءة').click();
  await expect(button(page, 'تسجيل تكرار، 2 من 3')).toBeVisible();
  await button(page, 'تسجيل تكرار، 2 من 3').click();
  await expect(page.getByText('سورة الفلق', { exact: true })).toBeVisible();
  await button(page, 'العودة').click();
  await button(page, 'فتح العدّاد').click();
  await expect(button(page, 'إضافة تكرار للذكر، العدد الحالي 1250')).toBeVisible();
  const restored = await saved(page);
  expect(restored.customCounters.entries[0]).toEqual({ ...old.customCounters.entries[0], goal: null, favorite: false });
  expect(restored.settings.fontSize).toBe(34);
  expect(restored.settings.autoAdvance).toBe(true);
});

test('missing offline files are detected and repaired without clearing saved data', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  await button(page, 'ابدأ القراءة').first().click();
  await button(page, 'أتممت القراءة، 0 من 1').click();
  await button(page, 'العودة').click();
  const before = await saved(page);
  await page.evaluate(async () => {
    const key = (await caches.keys()).find(key => key.startsWith('athkar-offline:'));
    const cache = await caches.open(key);
    const font = (await cache.keys()).find(request => request.url.endsWith('.ttf'));
    await cache.delete(font);
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByText('لم يكتمل التحميل بدون نت', { exact: true })).toBeVisible();
  await button(page, 'إعادة تجهيز الأوفلاين').click();
  await ready(page);
  expect(await saved(page)).toEqual(before);
  const status = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    return new Promise(resolve => {
      const channel = new MessageChannel();
      channel.port1.onmessage = event => { channel.port1.close(); resolve(event.data); };
      registration.active.postMessage({ type: 'OFFLINE_STATUS' }, [channel.port2]);
    });
  });
  expect(status.ready).toBe(true);
  expect(status.total).toBeGreaterThan(0);
  expect(status.cached).toBe(status.total);
});

test('a failed storage write leaves the displayed and saved count unchanged', async ({ page }) => {
  await page.goto('./');
  await button(page, 'إضافة ذكر جديد').click();
  await page.getByRole('textbox', { name: 'نص الذكر الجديد' }).fill('الحمد لله');
  await button(page, 'حفظ وبدء العدّ').click();
  const before = await saved(page);
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); }; });
  await button(page, 'إضافة تكرار للذكر، العدد الحالي 0').click();
  await expect(button(page, 'إضافة تكرار للذكر، العدد الحالي 0')).toBeVisible();
  await expect(page.getByText('تعذّر حفظ آخر تغيير. صدّر نسخة احتياطية وتأكد من مساحة الجهاز.')).toBeVisible();
  expect(await saved(page)).toEqual(before);
});

test('favorite and regular counters can be reordered and browsed in the displayed order', async ({ page }) => {
  const state = initialState();
  state.customCounters = { selected: 'c', entries: [
    { id: 'a', text: 'سبحان الله', count: 27, goal: 33, favorite: false },
    { id: 'b', text: 'الحمد لله', count: 7, goal: null, favorite: true },
    { id: 'c', text: 'الله أكبر', count: 4, goal: null, favorite: false },
  ] };
  await page.addInitScript(({ storageKey, state }) => {
    if (!localStorage.getItem(storageKey)) localStorage.setItem(storageKey, JSON.stringify(state));
  }, { storageKey, state });
  await page.goto('./');
  await button(page, 'فتح العدّاد').click();
  await button(page, 'قائمة أذكارك').click();
  const labels = () => page.getByRole('button', { name: /^فتح عدّاد/ }).evaluateAll(elements => elements.map(element => element.getAttribute('aria-label')));
  expect(await labels()).toEqual(['فتح عدّاد الحمد لله', 'فتح عدّاد سبحان الله', 'فتح عدّاد الله أكبر']);
  await button(page, 'رفع ترتيب الله أكبر').click();
  expect(await labels()).toEqual(['فتح عدّاد الحمد لله', 'فتح عدّاد الله أكبر', 'فتح عدّاد سبحان الله']);
  await button(page, 'فتح عدّاد الله أكبر').click();
  await button(page, 'العدّاد التالي').click();
  await expect(button(page, 'إضافة تكرار للذكر، العدد الحالي 27، الهدف 33')).toBeVisible();
  await page.reload();
  await button(page, 'فتح العدّاد').click();
  await expect(button(page, 'إضافة تكرار للذكر، العدد الحالي 27، الهدف 33')).toBeVisible();
  await page.screenshot({ path: '.check-results/counter-390.png', animations: 'disabled' });
  await button(page, 'العدّاد التالي').click();
  await expect(button(page, 'إضافة تكرار للذكر، العدد الحالي 7')).toBeVisible();
  expect((await saved(page)).customCounters.entries.map(entry => entry.count).sort((a, b) => a - b)).toEqual([4, 7, 27]);
});

for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 1280, height: 800 }]) {
  test(`reading and counting controls remain usable at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('./');
    await button(page, 'ابدأ القراءة').first().click();
    for (const name of ['الذكر السابق', 'الذكر التالي', 'أتممت القراءة، 0 من 1']) {
      await expect(button(page, name)).toBeInViewport();
    }
    await button(page, 'الذكر التالي').click();
    await expect(button(page, 'تسجيل تكرار، 0 من 3')).toBeInViewport();
    await expect(button(page, 'الذكر التالي')).toBeInViewport();
    await page.screenshot({ path: `.check-results/reading-${viewport.width}.png` });
  });
}
