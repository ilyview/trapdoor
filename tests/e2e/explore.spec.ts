import { expect, test } from '@playwright/test';
import { fenAfter } from '../../src/data/expand';
import { italian } from '../../src/data/openings/italian';

const board = '.explore .tb-board';

test.beforeEach(async ({ page }) => {
  await page.goto('/#/explore/italian');
  await expect(page.locator(board)).toHaveAttribute('data-fen', fenAfter(italian.main.moves, 0));
});

test('→ five times shows the position after five plies', async ({ page }) => {
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await expect(page.locator(board)).toHaveAttribute('data-fen', fenAfter(italian.main.moves, 5));
  await expect(page.locator('.explore__move')).toHaveText('3. Bc4');
});

test('no horizontal scroll', async ({ page }) => {
  const check = () =>
    page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  expect(await check()).toBe(true);
  await page.keyboard.press('End');
  expect(await check()).toBe(true);
});

test('a sideline chip switches the line', async ({ page }) => {
  const moves = () => page.locator('.mv').allTextContents();
  // Chips appear only once the cursor reaches their branch point (no spoilers).
  await expect(page.locator('.linechip', { hasText: 'Two Knights' })).toBeHidden();
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  const before = await moves();
  await page.locator('.linechip', { hasText: 'Two Knights' }).click();
  await expect(page).toHaveURL(/#\/explore\/italian\/two-knights$/);
  await expect(page.locator('.mv.is-current')).toHaveText('Nf6');
  const after = await moves();
  expect(after).not.toEqual(before);
  expect(after[5]).toBe('Nf6');
  await expect(page.locator('.linechip--main')).toBeVisible();
});

test('a sideways drag across the board steps forward, then back', async ({ page }) => {
  const box = (await page.locator('.explore__board').boundingBox())!;
  const y = box.y + box.height / 2;
  const drag = async (from: number, to: number) => {
    await page.mouse.move(from, y);
    await page.mouse.down();
    await page.mouse.move(to, y + 6, { steps: 5 });
    await page.mouse.up();
  };
  await drag(box.x + box.width * 0.8, box.x + box.width * 0.2);
  await expect(page.locator('.explore')).toHaveAttribute('data-n', '1');
  await drag(box.x + box.width * 0.2, box.x + box.width * 0.8);
  await expect(page.locator('.explore')).toHaveAttribute('data-n', '0');
});

test('the print link opens the opening’s cheat sheet PDF in a new tab', async ({ page, request }) => {
  const link = page.getByRole('link', { name: /Print cheat sheet/ });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', './print/cheatsheets/italian.pdf');
  await expect(link).toHaveAttribute('target', '_blank');
  const res = await request.get('/print/cheatsheets/italian.pdf');
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('application/pdf');
});
