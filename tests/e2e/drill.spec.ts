import { expect, test, type Page } from '@playwright/test';
import { Chess } from 'chess.js';
import { fenAfter } from '../../src/data/expand';
import type { Side } from '../../src/data/types';
import { albin } from '../../src/data/openings/albin';
import { italian } from '../../src/data/openings/italian';

const board = '.drill .tb-board';

/** Tap a square: the centre of its cell on the board as drawn. */
async function tap(page: Page, sq: string, side: Side, touch: boolean) {
  const box = (await page.locator('.drill .tb-grid').boundingBox())!;
  const f = 'abcdefgh'.indexOf(sq[0]);
  const r = Number(sq[1]) - 1;
  const col = side === 'white' ? f : 7 - f;
  const row = side === 'white' ? 7 - r : r;
  const x = box.x + ((col + 0.5) * box.width) / 8;
  const y = box.y + ((row + 0.5) * box.height) / 8;
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

/** Play the player's plies of `sans` by taps, waiting for each reply and the next prompt. */
async function playLine(page: Page, sans: string[], side: Side, touch: boolean, promo?: (i: number) => Promise<void>) {
  const g = new Chess();
  for (let i = 0; i < sans.length; i++) {
    const m = g.move(sans[i]);
    const mine = i % 2 === (side === 'white' ? 0 : 1);
    if (!mine) continue;
    await expect(page.locator(`.drill .mv.is-current[data-ply="${i}"]`)).toHaveText('?');
    await expect(page.locator(board)).toHaveAttribute('data-fen', fenAfter(sans.map((san) => ({ san, idea: '' })), i));
    await tap(page, m.from, side, touch);
    await tap(page, m.to, side, touch);
    if (m.promotion && promo) await promo(i);
  }
}

/** Nothing in the prompt is covered by the sticky buttons, and it is all on screen. */
async function expectPromptClear(page: Page) {
  const nav = (await page.locator('.drill__nav').boundingBox())!;
  for (const sel of ['.drill__kicker', '.drill__move', '.drill__text', '.drill__note']) {
    const part = page.locator(`${sel}:visible`).last();
    if ((await part.count()) === 0) continue; // no recap before the first move
    await expect(part).toBeInViewport({ ratio: 1 });
    const b = (await part.boundingBox())!;
    const overlaps =
      b.x < nav.x + nav.width && nav.x < b.x + b.width && b.y < nav.y + nav.height && nav.y < b.y + b.height;
    expect(overlaps, `${sel} is not covered by the buttons`).toBe(false);
  }
  await expect(page.locator('.drill__answer')).toBeInViewport({ ratio: 1 });
  await expect(page.locator(`${board} .tb-ring`)).toBeInViewport();
}

const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('trapdoor:v1') ?? '{"cards":{}}') as { cards: Record<string, { reps: number }> });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
});

test('plays the Italian main line by taps and saves the card', async ({ page }, info) => {
  const touch = !!info.project.use.hasTouch;
  await page.goto('/#/drill/italian');
  await expect(page.locator('.drill__move')).toHaveText('Main line');
  await expect(page.locator('.drill__kicker')).toHaveText('You play White');
  await page.locator('.drill__start').click();
  await playLine(page, italian.main.moves.map((p) => p.san), 'white', touch);
  await expect(page.locator('.drill')).toHaveAttribute('data-phase', 'result');
  await expect(page.locator('.drill__move')).toHaveText('Clean — no hints');
  await expect(page.locator('.drill__text')).toHaveText('Back tomorrow.');
  await expect(page.locator(board)).toHaveAttribute('data-fen', fenAfter(italian.main.moves, italian.main.moves.length));
  const state = await saved(page);
  expect(state.cards['italian/main']).toMatchObject({ reps: 1 });
});

test('one wrong move turns the lights out on the piece to move', async ({ page }, info) => {
  const touch = !!info.project.use.hasTouch;
  await page.goto('/#/drill/italian/main');
  await page.locator('.drill__start').click();
  await expect(page.locator('.drill .mv.is-current')).toHaveText('?');
  await tap(page, 'a2', 'white', touch);
  await tap(page, 'a3', 'white', touch);
  await expect(page.locator(`${board} .tb-ring`)).toHaveAttribute('data-square', 'e2');
  await expect(page.locator(board)).toHaveClass(/tb-board--lights-out/);
  await expect(page.locator(board)).toHaveAttribute('data-fen', fenAfter(italian.main.moves, 0));
  await expect(page.locator('.drill__text')).toHaveText('Not quite. Look at the lit piece.');
  await expectPromptClear(page);
});

test('mid-line, the hint text and recap stay clear of the buttons', async ({ page }, info) => {
  const touch = !!info.project.use.hasTouch;
  await page.goto('/#/drill/italian/main');
  await page.locator('.drill__start').click();
  await expect(page.locator('.drill .mv.is-current[data-ply="0"]')).toHaveText('?');
  await tap(page, 'e2', 'white', touch);
  await tap(page, 'e4', 'white', touch);
  await expect(page.locator('.drill .mv.is-current[data-ply="2"]')).toHaveText('?');
  await tap(page, 'g1', 'white', touch);
  await tap(page, 'h3', 'white', touch);
  await expect(page.locator(`${board} .tb-ring`)).toHaveAttribute('data-square', 'g1');
  await expect(page.locator('.drill__text')).toHaveText('Not quite. Look at the lit piece.');
  await expectPromptClear(page);
  await page.screenshot({ path: info.outputPath(`hint-${info.project.name}.png`) });
});

test('the Lasker Trap drill accepts the knight underpromotion', async ({ page }, info) => {
  const touch = !!info.project.use.hasTouch;
  const trap = albin.traps.find((t) => t.id === 'lasker')!;
  const sans = trap.moves.slice(0, trap.punchlinePly + 1).map((p) => p.san);
  expect(sans.at(-1)).toBe('fxg1=N+');
  await page.goto('/#/drill/albin/trap-lasker');
  await expect(page.locator('.drill__move')).toHaveText('Lasker Trap');
  await page.locator('.drill__start').click();
  await playLine(page, sans, 'black', touch, async () => {
    const knight = page.locator('.tb-promo__option[data-piece="n"]');
    await expect(page.locator('.tb-promo__option')).toHaveCount(4);
    await knight.click();
  });
  await expect(page.locator('.drill')).toHaveAttribute('data-phase', 'result');
  await expect(page.locator(board)).toHaveAttribute('data-fen', fenAfter(trap.moves, trap.punchlinePly + 1));
  await expect(page.locator('.drill__text')).toHaveText(trap.caption);
  const state = await saved(page);
  expect(state.cards).toEqual({});
});

test('no horizontal scroll while drilling', async ({ page }) => {
  await page.goto('/#/drill/italian/main');
  await page.locator('.drill__start').click();
  await expect(page.locator('.drill .mv.is-current')).toHaveText('?');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
