import { expect, test, type Page } from '@playwright/test';

/**
 * Phone: the current-move chip never sits on the tab bar's edge. At first sight it is either
 * fully clear of the bar (and of the opaque band just above it) or fully hidden behind them;
 * and scrolled to the end of the page, it sits fully clear of both.
 */
test.use({ reducedMotion: 'reduce' });

async function chipVsBar(page: Page) {
  return page.evaluate(() => {
    const chip = document.querySelector('.mv.is-current')!.getBoundingClientRect();
    const bar = document.querySelector('.tabbar')!.getBoundingClientRect();
    const band = parseFloat(getComputedStyle(document.querySelector('.tabbar')!, '::before').height) || 0;
    return { top: chip.top, bottom: chip.bottom, barTop: bar.top, edge: bar.top - band };
  });
}

const CASES = [
  { name: 'explore-italian after 2. Nf3 at 611×875', size: { width: 611, height: 875 }, url: '/#/explore/italian', steps: 3 },
  { name: 'explore-italian at its end at 611×875', size: { width: 611, height: 875 }, url: '/#/explore/italian', steps: 40 },
  { name: 'caro-kann smothered mate at 390×844', size: { width: 390, height: 844 }, url: '/#/traps/caro-kann/smothered-d6', steps: 40 },
  { name: 'caro-kann smothered mate at 360×640', size: { width: 360, height: 640 }, url: '/#/traps/caro-kann/smothered-d6', steps: 40 },
];

for (const c of CASES) {
  test(`the current-move chip stays off the tab bar: ${c.name}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'The tab bar is the phone’s.');
    await page.setViewportSize(c.size);
    await page.goto(c.url);
    await page.locator('.tb-board').first().waitFor();
    for (let i = 0; i < c.steps; i++) await page.keyboard.press('ArrowRight');
    await expect(page.locator('.mv.is-current')).toHaveCount(1);
    const r = await chipVsBar(page);
    // No sliver: fully above the band, or fully behind it.
    expect(r.bottom <= r.edge || r.top >= r.edge, JSON.stringify(r)).toBe(true);
    // And the page's bottom padding lets it scroll fully clear of the bar.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const s = await chipVsBar(page);
    expect(s.bottom, JSON.stringify(s)).toBeLessThanOrEqual(s.edge);
  });
}
