import site from './site.config.ts';
import { defineE2E } from './standards/config.ts';

// Desktop and phone (Pixel 7) Chrome. Firefox and WebKit run when E2E_BROWSERS=webkit,firefox
// (CI sets it; locally run `npx playwright install firefox webkit` once first).
export default defineE2E(site, {
  mobile: true,
  engines: ['webkit', 'firefox'],
  timeout: 60_000,
  expectTimeout: 20_000,
});
