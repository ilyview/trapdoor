import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/#/');
});

test('the up-next board, its idea and the main action are on screen, clear of the tab bar', async ({ page }, info) => {
  await expect(page.locator('.explore--home .tb-board')).toBeVisible();
  await expect(page.locator('.home__cta')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.explore--home .explore__idea')).toBeInViewport({ ratio: 1 });
  const noScroll = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  expect(noScroll).toBe(true);
  if (info.project.name !== 'phone') return;
  const r = await page.evaluate(() => {
    const rect = (s: string) => document.querySelector(s)!.getBoundingClientRect();
    return { cta: rect('.home__cta'), tabbar: rect('.tabbar'), board: rect('.explore--home .tb-board') };
  });
  expect(r.cta.bottom).toBeLessThanOrEqual(r.tabbar.top);
  expect(r.board.width).toBeGreaterThanOrEqual(280);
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
