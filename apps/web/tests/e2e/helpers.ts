import type { Page } from '@playwright/test';

/** Waits until every Astro island on the page has hydrated. */
export async function hydrated(page: Page) {
  await page.waitForFunction(() => !document.querySelector('astro-island[ssr]'));
}
