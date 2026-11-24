import type { BrandConfig } from './brand.ts';

/**
 * Social card of Xtraplaytion: the one image used for link previews and for the GitHub social preview.
 * Edit the values below and run `npm run brand`; the layout itself is in brand.ts.
 * Paths are relative to the folder that holds `public/`.
 */
export default {
  name: 'Xtraplaytion',
  // The wordmark as HTML. The families are the ones listed in `fonts`; an accent letter is a coloured span.
  wordmark: `<span style="font-family:Inter;font-weight:600;letter-spacing:-.03em"><span style="color:#7fa8ff">X</span>traplaytion</span>`,
  wordmarkSize: 112,
  // One short creative line, specific to this project.
  line: 'Watch models learn, and fail.',
  background: '#0d121c',
  // Accent: rules, diamonds, first glow and most lights. Secondary: second glow and some lights.
  primary: '#7fa8ff',
  secondary: '#ff8a65',
  // The icon tile shown on the card.
  icon: 'public/favicon.svg',
  bodyFont: 'Inter',
  fonts: [
    { family: 'Inter', file: 'scripts/brand/fonts/inter-600-normal.woff', weight: 600 },
    { family: 'Inter', file: 'scripts/brand/fonts/inter-400-normal.woff', weight: 400 },
  ],
  output: 'public/og-image.jpg',
} satisfies BrandConfig;
