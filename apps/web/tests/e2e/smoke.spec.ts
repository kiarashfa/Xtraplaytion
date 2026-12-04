import { expect, test } from './standards/fixtures.ts';
import { hydrated } from './helpers.ts';

test('home page renders without errors, CSP violations or third-party requests', async ({
  page,
  problems,
  external,
}) => {
  const res = await page.goto('./', { waitUntil: 'networkidle' });
  expect(res?.status()).toBe(200);
  expect(await page.title()).toBe('Xtraplaytion');
  expect(await page.getByRole('heading', { level: 1 }).isVisible()).toBe(true);
  expect(await page.getByRole('img', { name: /Illustration/ }).isVisible()).toBe(true);
  expect(problems).toEqual([]);
  expect(external).toEqual([]);
});

test('theme toggle switches and persists', async ({ page, problems }) => {
  await page.goto('./');
  await hydrated(page);
  const theme = () => page.getAttribute('html', 'data-theme');
  const cycle = page.locator('[data-theme-cycle]');
  if (await cycle.isVisible()) {
    // Phones: one button steps through System, Light, Dark.
    await cycle.click();
    expect(await theme()).toBe('light');
    await cycle.click();
    expect(await theme()).toBe('dark');
    await page.reload();
    await hydrated(page);
    expect(await theme()).toBe('dark');
    expect(await cycle.getAttribute('aria-label')).toContain('Dark');
    expect(problems).toEqual([]);
    return;
  }
  await page.getByRole('radio', { name: 'Dark' }).check({ force: true });
  expect(await theme()).toBe('dark');
  await page.reload();
  await hydrated(page);
  expect(await theme()).toBe('dark');
  expect(await page.getByRole('radio', { name: 'Dark' }).isChecked()).toBe(true);
  await page.getByRole('radio', { name: 'Light' }).check({ force: true });
  expect(await theme()).toBe('light');
  expect(problems).toEqual([]);
});

test('system theme follows the OS setting', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('./');
  await hydrated(page);
  expect(await page.getAttribute('html', 'data-theme')).toBe('dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => page.getAttribute('html', 'data-theme')).toBe('light');
});

test('unknown paths show the 404 page', async ({ page, baseURL }) => {
  const res = await page.goto('./this-page-does-not-exist');
  expect(res?.status()).toBe(404);
  expect(await page.getByRole('heading', { level: 1 }).textContent()).toBe(
    'This page is outside the training range.',
  );
  await page.getByRole('link', { name: 'Go to the home page' }).click();
  await page.waitForURL(baseURL);
});

test('third-party notices are published', async ({ context }) => {
  const res = await context.request.get('THIRD_PARTY.md');
  expect(res.status()).toBe(200);
  expect(await res.text()).toContain('# Third-party material');
});

test('layout has no horizontal scroll', async ({ page }) => {
  await page.goto('./');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
