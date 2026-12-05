import { expect, test } from '@playwright/test';

// WebGL in headless Chromium is SwiftShader, which recent Chromium only allows with this flag.
test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] } });

async function installed(page: import('@playwright/test').Page) {
  await page.goto('/?e2e');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
}

test('phone: the home screen and a deep route load with no network', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'phone', 'phone project only');
  await installed(page);
  await context.setOffline(true);

  await page.reload();
  await expect(page.locator('.shell')).toHaveAttribute('data-route', 'home');
  await expect(page.locator('.stage')).toBeVisible();

  // A real navigation (new document) to the route, served by the service worker.
  await page.goto('about:blank');
  await page.goto('/#/explore/italian');
  await expect(page.locator('.shell')).toHaveAttribute('data-route', 'explore');
  await expect(page.locator('.stage__views')).not.toBeEmpty();
  await page.screenshot({ path: test.info().outputPath('offline-explore.png') });
});

test('desktop: the 3D board loads its GLB pieces offline', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'desktop', 'One WebGL run is enough: desktop only.');
  await installed(page);
  const hasGl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'));
  test.skip(!hasGl && process.env.TRAPDOOR_SKIP_WEBGL === '1', 'TRAPDOOR_SKIP_WEBGL=1: no WebGL in this environment.');
  expect(hasGl, 'WebGL 2 is needed; set TRAPDOOR_SKIP_WEBGL=1 to skip').toBe(true);

  await context.setOffline(true);
  await page.goto('about:blank');
  await page.goto('/?e2e#/drill/italian/main');
  await expect(page.locator('.drill .tb-board')).toBeVisible();
  await page.locator('.drill__seg-btn', { hasText: '3D' }).click();
  await expect(page.locator('.drill .tb3-board canvas')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.drill .tb3-board')).toHaveAttribute('data-pieces', 'glb');
});
