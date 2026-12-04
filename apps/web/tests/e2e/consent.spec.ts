import { GA_MEASUREMENT_ID } from '../../src/config/measurement-id.ts';
import { expect, test } from './standards/fixtures.ts';

const GA_ID = GA_MEASUREMENT_ID;

// The shared suite (standards/standards.spec.ts) covers: the bar on a first visit with nothing sent,
// Reject remembered. These are the rest.
test.describe('first-time visitor', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('accept loads GA4 without the fragment or query of the page', async ({
    page,
    gaRequests,
    baseURL,
  }) => {
    await page.addInitScript(() => localStorage.setItem('kfa-consent-debug', '1'));
    await page.goto('./?q=private#experiment=private');
    await page.getByRole('button', { name: 'Accept' }).click();
    await expect.poll(() => gaRequests.length).toBeGreaterThan(0);
    expect(gaRequests[0]).toContain(`googletagmanager.com/gtag/js?id=${GA_ID}`);
    const calls = await page.evaluate(() =>
      (window as unknown as { dataLayer: IArguments[] }).dataLayer.map((args) => Array.from(args)),
    );
    const config = calls.find((args) => args[0] === 'config');
    expect(config?.[1]).toBe(GA_ID);
    const settings = config?.[2] as Record<string, unknown>;
    expect(settings['allow_google_signals']).toBe(false);
    expect(settings['allow_ad_personalization_signals']).toBe(false);
    const view = calls.find((args) => args[0] === 'event' && args[1] === 'page_view');
    const fields = view?.[2] as Record<string, unknown>;
    expect(fields['page_location']).toBe(new URL(baseURL ?? '').href);
  });
});

test('cookie settings reopens the bar', async ({ page }) => {
  await page.goto('./');
  const bar = page.getByRole('region', { name: 'Cookie consent' });
  expect(await bar.isVisible()).toBe(false);
  await page.getByRole('button', { name: 'Cookie settings' }).click();
  expect(await bar.isVisible()).toBe(true);
});
