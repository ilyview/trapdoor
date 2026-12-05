import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/#/');
});

/** The visible gold buttons (Next move is outlined while something is due). */
const golds = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.btn--primary')]
      .filter((b) => b.offsetParent !== null && getComputedStyle(b).backgroundColor !== 'rgba(0, 0, 0, 0)')
      .map((b) => b.className),
  );

test('nothing due: the board, its idea and the gold Next move are on screen, clear of the tab bar', async ({ page }, info) => {
  await expect(page.locator('.explore--home .tb-board')).toBeVisible();
  await expect(page.locator('.explore--home .explore__next')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.explore--home .explore__idea')).toBeInViewport({ ratio: 1 });
  // One gold action: Next move. Explore is a quiet link (desktop) or the tab (phone).
  expect(await golds(page)).toEqual([expect.stringContaining('explore__next')]);
  await expect(page.locator('.home__cta')).toHaveCount(0);
  const noScroll = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  expect(noScroll).toBe(true);
  if (info.project.name !== 'phone') return;
  const r = await page.evaluate(() => {
    const rect = (s: string) => document.querySelector(s)!.getBoundingClientRect();
    const name = document.querySelector('.explore__picker-name')!;
    return { next: rect('.explore--home .explore__next'), tabbar: rect('.tabbar'), board: rect('.explore--home .tb-board'), cut: name.scrollWidth > name.clientWidth };
  });
  expect(r.next.bottom).toBeLessThanOrEqual(r.tabbar.top);
  expect(r.board.width).toBeGreaterThanOrEqual(280);
  // The opening pill shows its whole name ("Accelerated London") at 360.
  expect(r.cut).toBe(false);
});

test('something due: Start drill is the one gold action, on screen and clear of the tab bar', async ({ page }, info) => {
  await page.evaluate(() => {
    const now = Date.now();
    const card = (id: string, days: number) => ({ id, due: now - days * 86_400_000, intervalDays: 1, ease: 2.5, reps: 1, lapses: 0 });
    localStorage.setItem(
      'trapdoor:v1',
      JSON.stringify({ version: 1, cards: { 'italian/two-knights': card('italian/two-knights', 2) }, settings: { boardMode: '2d', includeAdvanced: false } }),
    );
  });
  await page.reload();
  await expect(page.locator('.home__cta')).toHaveAttribute('href', '#/drill');
  await expect(page.locator('.home__cta')).toBeInViewport({ ratio: 1 });
  expect(await golds(page)).toEqual([expect.stringContaining('home__cta')]);
  if (info.project.name !== 'phone') return;
  const r = await page.evaluate(() => ({
    cta: document.querySelector('.home__cta')!.getBoundingClientRect().bottom,
    tabbar: document.querySelector('.tabbar')!.getBoundingClientRect().top,
  }));
  expect(r.cta).toBeLessThanOrEqual(r.tabbar);
});

test('Next steps the preview in place; the opening pill opens the sheet of openings (phone)', async ({ page }, info) => {
  await page.locator('.explore--home .explore__next').click();
  await expect(page.locator('.explore--home')).toHaveAttribute('data-n', '1');
  await expect(page).toHaveURL(/#\/$/);
  test.skip(info.project.name !== 'phone', 'The pill is the phone’s way to the openings; desktop has the rail.');
  await page.locator('.explore--home .explore__picker').click();
  const sheet = page.locator('dialog.sheet');
  await expect(sheet).toBeVisible();
  await sheet.locator('a[href="#/explore/italian"]').click();
  await expect(page).toHaveURL(/#\/explore\/italian$/);
  await expect(page.locator('dialog.sheet')).toHaveCount(0);
});
