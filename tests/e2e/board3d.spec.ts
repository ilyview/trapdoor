import { expect, test, type Page } from '@playwright/test';
import { fenAfter } from '../../src/data/expand';
import { italian } from '../../src/data/openings/italian';

// WebGL in headless Chromium is SwiftShader, which recent Chromium only allows with this flag.
test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] } });

const board = '.drill .tb3-board';

/** Tap a square of the 3D board where the board's test hook says it is on screen. */
async function tap(page: Page, sq: string) {
  const p = await page.evaluate((s) => window.__trapdoor3d!.squareToClient(s), sq);
  await page.mouse.click(p.x, p.y);
}

test('3D Drill: the board loads, shows its FEN and takes the first move by taps', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'One WebGL run is enough: desktop only.');
  await page.goto('/?e2e');
  await page.evaluate(() => localStorage.clear());
  const webgl = await page.evaluate(() => {
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  });
  // No silent skip: without WebGL this test fails, unless TRAPDOOR_SKIP_WEBGL=1 says so on purpose.
  test.skip(!webgl && process.env.TRAPDOOR_SKIP_WEBGL === '1', 'TRAPDOOR_SKIP_WEBGL=1: no WebGL in this environment.');
  expect(webgl, 'WebGL 2 is needed (headless Chromium runs SwiftShader with --enable-unsafe-swiftshader); set TRAPDOOR_SKIP_WEBGL=1 to skip').toBe(true);

  await page.goto('/?e2e#/drill/italian/main');
  await expect(page.locator('.drill .tb-board')).toBeVisible();
  await page.locator('.drill__seg-btn', { hasText: '3D' }).click();
  await expect(page.locator(`${board} canvas`)).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.drill .tb-board')).toHaveCount(0);
  await expect(page.locator(board)).toHaveAttribute('data-fen', fenAfter(italian.main.moves, 0));
  await expect(page.locator(board)).toHaveAttribute('data-pieces', 'glb');
  const box = (await page.locator(`${board} canvas`).boundingBox())!;
  expect(box.width).toBeGreaterThan(300);
  // Rendering is on demand: a still board asks for no animation frames.
  const frames = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let n = 0;
        const raf = window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame = (cb) => {
          n++;
          return raf(cb);
        };
        setTimeout(() => {
          window.requestAnimationFrame = raf;
          resolve(n);
        }, 1500);
      }),
  );
  expect(frames).toBe(0);

  await page.locator('.drill__start').click();
  await expect(page.locator(`${board}.tb3-board--interactive`)).toHaveCount(1);
  await tap(page, 'e2');
  await tap(page, 'e4');
  // The move is taken and Black's reply plays in.
  await expect(page.locator(board)).toHaveAttribute('data-fen', fenAfter(italian.main.moves, 2));
  await expect(page.locator('.drill .mv[data-ply="0"]')).toHaveText('e4');

  // The choice is remembered.
  const mode = await page.evaluate(() => JSON.parse(localStorage.getItem('trapdoor:v1')!).settings.boardMode);
  expect(mode).toBe('3d');
  await page.reload();
  await expect(page.locator(`${board} canvas`)).toBeVisible({ timeout: 20_000 });
});
