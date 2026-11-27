// Browser targets and page helpers for the e2e tests (playwright-core, no bundled browsers).
import {
  chromium,
  devices,
  firefox,
  webkit,
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type Page,
} from 'playwright-core';
import type { ConsentChoice } from '../src/lib/consent.ts';

const CONSENT_KEY = 'kfa-consent';

export interface Target {
  name: string;
  launch: () => Promise<Browser>;
  context: BrowserContextOptions;
}

const launchers: Record<string, () => Promise<Browser>> = {
  chrome: () => chromium.launch({ channel: 'chrome' }),
  msedge: () => chromium.launch({ channel: 'msedge' }),
  firefox: () => firefox.launch(),
  webkit: () => webkit.launch(),
};

const { defaultBrowserType: _ignored, ...pixel7 } = devices['Pixel 7'];

/**
 * Engines to test, from XP_BROWSERS (comma separated). Default: the installed Google Chrome.
 * CI adds firefox and webkit, installed with `playwright-core install`.
 */
export const targets: Target[] = (process.env['XP_BROWSERS'] ?? 'chrome')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
  .flatMap((name) => {
    const launch = launchers[name];
    if (!launch) throw new Error(`Unknown browser "${name}". Use: ${Object.keys(launchers)}`);
    const list: Target[] = [{ name, launch, context: { viewport: { width: 1280, height: 800 } } }];
    if (name === 'chrome') list.push({ name: 'chrome-mobile', launch, context: pixel7 });
    return list;
  });

export interface Session {
  context: BrowserContext;
  page: Page;
  /** Page errors, console errors and CSP violations. */
  problems: string[];
  /** Requests to other origins. They are answered locally and never reach the network. */
  external: string[];
}

export async function openPage(
  browser: Browser,
  target: Target,
  baseURL: string,
  options: { consent?: ConsentChoice | null; colorScheme?: 'light' | 'dark'; debug?: boolean } = {},
): Promise<Session> {
  const origin = new URL(baseURL).origin;
  // Most tests act as a returning visitor who already declined analytics.
  const consent = options.consent === undefined ? 'denied' : options.consent;
  const storage: { name: string; value: string }[] = [];
  if (consent) {
    const record = { v: 1, analytics: consent, at: new Date().toISOString() };
    storage.push({ name: CONSENT_KEY, value: JSON.stringify(record) });
  }
  // Localhost never reports unless this flag is set: tests that watch the Google request set it.
  if (options.debug) storage.push({ name: 'kfa-consent-debug', value: '1' });
  const context = await browser.newContext({
    ...target.context,
    baseURL,
    colorScheme: options.colorScheme ?? 'light',
    storageState: {
      cookies: [],
      origins: storage.length ? [{ origin, localStorage: storage }] : [],
    },
  });
  const external: string[] = [];
  await context.route('**/*', (route) => {
    const url = route.request().url();
    // Blob URLs are local (WebKit sends them through the router too).
    if (url.startsWith(origin) || url.startsWith('blob:')) return route.continue();
    external.push(url);
    return route.fulfill({ status: 200, contentType: 'text/javascript', body: '' });
  });
  const page = await context.newPage();
  const problems: string[] = [];
  page.on('pageerror', (e) => {
    // WebKit reports a same-origin app chunk (worker or recording) whose load a navigation
    // cancelled as an access control error. The page is leaving, so it is not a page error.
    if (/\/_astro\/[^ ]+ due to access control checks/.test(e.message)) return;
    problems.push(`pageerror: ${e.message}`);
  });
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text();
    // Firefox logs a load that a navigation cancelled (NS_BINDING_ABORTED, 0x804B0002), such as
    // a font still downloading when a test moves on, as an error. It comes from leaving the page,
    // not from the page; Chrome and WebKit stay silent about the same thing.
    if (text.includes('status=2152398850')) return;
    problems.push(`console: ${text}`);
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  return { context, page, problems, external };
}

/** Waits until every Astro island on the page has hydrated. */
export async function hydrated(page: Page) {
  await page.waitForFunction(() => !document.querySelector('astro-island[ssr]'));
}
