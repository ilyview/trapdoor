import { expect, test } from '@playwright/test';
import { fenAfter } from '../../src/data/expand';
import { ALL_OPENINGS } from '../../src/data/openings';
import { albin } from '../../src/data/openings/albin';

// WebGL in headless Chromium is SwiftShader, which recent Chromium only allows with this flag.
test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] } });

const lasker = albin.traps.find((t) => t.id === 'lasker')!;
const END = lasker.punchlinePly + 1;
const TRAPS = ALL_OPENINGS.reduce((n, o) => n + o.traps.length, 0);

test.describe('reduced motion: the 2D step-through', () => {
  test.use({ reducedMotion: 'reduce' });

  test('gallery → Lasker Trap → Next to the punchline shows the caption', async ({ page }) => {
    await page.goto('/#/traps');
    await expect(page.locator('.tgal')).toHaveAttribute('data-count', String(TRAPS));
    await expect(page.locator('.tcard')).toHaveCount(TRAPS);
    await expect(page.locator('.tgroup', { hasText: 'Albin Countergambit' })).toBeVisible();
    const noScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
    expect(await noScroll()).toBe(true);

    await page.locator('.tcard[data-trap="lasker"]').click();
    await expect(page).toHaveURL(/#\/traps\/albin\/lasker$/);
    const root = page.locator('.traps');
    await expect(root).toHaveAttribute('data-mode', '2d');
    await expect(page.locator('.traps .tb-board')).toHaveAttribute('data-fen', fenAfter(lasker.moves, 0));
    await expect(page.locator('.traps__note')).toBeHidden();

    for (let i = 0; i < END; i++) await page.locator('.traps__next').click();
    await expect(root).toHaveAttribute('data-n', String(END));
    await expect(page.locator('.traps .tb-board')).toHaveAttribute('data-fen', fenAfter(lasker.moves, END));
    await expect(root).toHaveClass(/traps--dark/);
    await expect(page.locator('.traps__move')).toHaveText('7… fxg1=N+');
    await expect(page.locator('.traps__caption')).toBeVisible();
    await expect(page.locator('.traps__caption')).toHaveText(lasker.caption);
    await expect(page.locator('.traps__next')).toBeDisabled();
    await expect(page.locator('.traps__drill')).toHaveAttribute('href', '#/drill/albin/trap-lasker');
    expect(await noScroll()).toBe(true);
  });
});

test('3D theatre: the trap plays to the end and the caption appears', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'One WebGL run is enough: desktop only.');
  await page.goto('/');
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'));
  // No silent skip: without WebGL this test fails, unless TRAPDOOR_SKIP_WEBGL=1 says so on purpose.
  test.skip(!webgl && process.env.TRAPDOOR_SKIP_WEBGL === '1', 'TRAPDOOR_SKIP_WEBGL=1: no WebGL in this environment.');
  expect(webgl, 'WebGL 2 is needed (headless Chromium runs SwiftShader with --enable-unsafe-swiftshader); set TRAPDOOR_SKIP_WEBGL=1 to skip').toBe(true);

  await page.goto('/#/traps/albin');
  await page.locator('.tcard[data-trap="lasker"]').click();
  const root = page.locator('.traps');
  await expect(root).toHaveAttribute('data-mode', '3d', { timeout: 20_000 });
  await expect(page.locator('.traps .tb3-board canvas')).toBeVisible();
  await expect(page.locator('.traps .tb-board')).toHaveCount(0);
  await expect(root).toHaveAttribute('data-state', 'playing');
  // The whole sequence is 12 s or less (plus SwiftShader's slower frames).
  await expect(root).toHaveAttribute('data-state', 'done', { timeout: 20_000 });
  await expect(root).toHaveAttribute('data-n', String(END));
  await expect(page.locator('.traps .tb3-board')).toHaveAttribute('data-fen', fenAfter(lasker.moves, END));
  await expect(root).toHaveClass(/traps--dark/);
  await expect(page.locator('.traps__caption')).toBeVisible();
  await expect(page.locator('.traps__caption')).toHaveText(lasker.caption);

  // Replay starts it again from the top.
  await page.locator('.traps__replay').click();
  await expect(root).toHaveAttribute('data-state', 'playing');
  await expect(root).not.toHaveClass(/traps--dark/);
});

test.describe('phone: the punchline fits the screen', () => {
  test.use({ reducedMotion: 'reduce' });

  for (const size of [null, { width: 390, height: 844 }] as const) {
    for (const trap of ['albin/lasker', 'caro-kann/smothered-d6']) {
      test(`${trap} at ${size ? `${size.width}×${size.height}` : 'the project size'}: caption clear of Back / Next and the tab bar`, async ({ page }, info) => {
        test.skip(info.project.name !== 'phone', 'Phone layout only.');
        if (size) await page.setViewportSize(size);
        await page.goto(`/#/traps/${trap}`);
        await expect(page.locator('.traps')).toHaveAttribute('data-mode', '2d');
        await page.keyboard.press('End');
        await expect(page.locator('.traps')).toHaveClass(/traps--dark/);
        const note = page.locator('.traps__note');
        await expect(note).toBeVisible();
        // No scroll by the visitor: the screen brings the caption up itself if it has to.
        const r = await page.evaluate(() => {
          const rect = (s: string) => document.querySelector(s)!.getBoundingClientRect();
          return { note: rect('.traps__note'), nav: rect('.traps__nav'), tabbar: rect('.tabbar'), board: rect('.traps__board'), move: rect('.traps__move'), vh: window.innerHeight };
        });
        expect(r.note.top).toBeGreaterThanOrEqual(0);
        expect(r.note.bottom).toBeLessThanOrEqual(r.vh);
        expect(r.note.bottom).toBeLessThanOrEqual(r.nav.top);
        expect(r.note.bottom).toBeLessThanOrEqual(r.tabbar.top);
        expect(r.nav.bottom).toBeLessThanOrEqual(r.tabbar.top + 0.5);
        // The punchline's move is on screen too, and the board is not squeezed away.
        expect(r.move.top).toBeGreaterThanOrEqual(0);
        expect(r.board.height).toBeGreaterThanOrEqual(200);
      });
    }
  }
});
