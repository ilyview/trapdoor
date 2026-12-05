import { expect, test } from '@playwright/test';

test.describe('offline', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) > 500, 'phone project only');

  test('the app loads and routes with no network after the first visit', async ({ page, context }) => {
    await page.goto('/');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    // Wait until the worker controls the page (autoUpdate claims clients on activation).
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);

    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('#app .shell')).toBeVisible();
    await expect(page.locator('.shell')).toHaveAttribute('data-route', 'home');
    await expect(page.locator('.stage')).toBeVisible();

    await page.goto('/#/explore/italian');
    await expect(page.locator('.shell')).toHaveAttribute('data-route', 'explore');
    await page.screenshot({ path: '/tmp/claude-1000/s/980242133142/scratchpad/pwa-shots/offline-explore.png' });
  });
});
