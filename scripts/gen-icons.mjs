// Generates the minimalist Swiss-editorial Jamesfolio app icons (no network):
// pure crisp white squircle with a bold solid-black geometric "J" + ascending folio bar monogram.
// Run: npm run icons
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const OUT = path.resolve(import.meta.dirname, '../public/icons');
const SIZE = 512;
const CENTER = SIZE / 2;

/** Bold geometric black "J" cradling two ascending portfolio bars — pure monochrome on crisp white. */
const mark = (detail) => {
  const sw = detail ? 54 : 60;
  const rx = detail ? 16 : 18;
  return [
    `<rect x="148" y="214" width="54" height="54" rx="${rx}" fill="#09090b"/>`,
    `<rect x="228" y="160" width="54" height="108" rx="${rx}" fill="#09090b"/>`,
    `<path d="M337 141 V286 C337 340 296 371 242 371 C198 371 168 354 156 330" fill="none" stroke="#09090b" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`,
  ].join('');
};

function svg({ rounded, detail = true }) {
  const tile = rounded
    ? `<rect x="4" y="4" width="${SIZE - 8}" height="${SIZE - 8}" rx="128" fill="#ffffff" stroke="#e4e4e7" stroke-width="8"/>`
    : `<rect width="${SIZE}" height="${SIZE}" fill="#ffffff"/>`;
  const scale = rounded ? 1 : 0.82;
  const glyph = `<g transform="translate(${CENTER} ${CENTER}) scale(${scale}) translate(${-CENTER} ${-CENTER})">${mark(detail)}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}">${tile}${glyph}</svg>\n`;
}

const SOURCES = {
  logo: svg({ rounded: true }),
  small: svg({ rounded: true, detail: false }),
  bleed: svg({ rounded: false }),
};

const PNGS = [
  ['icon-192.png', 192, 'logo'],
  ['icon-512.png', 512, 'logo'],
  ['maskable-512.png', 512, 'bleed'],
  ['apple-touch-icon.png', 180, 'bleed'],
  ['favicon-32.png', 32, 'small'],
];

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'logo.svg'), SOURCES.logo);
fs.writeFileSync(path.join(OUT, 'favicon.svg'), SOURCES.small);

async function launchBrowser() {
  for (const opts of [{ channel: 'chrome' }, { channel: 'msedge' }, {}]) {
    try {
      return await chromium.launch(opts);
    } catch {
      // try next channel
    }
  }
  return null;
}

const browser = await launchBrowser();
if (browser) {
  try {
    for (const [name, size, source] of PNGS) {
      const page = await browser.newPage({ viewport: { width: size, height: size } });
      const src = `data:image/svg+xml;base64,${Buffer.from(SOURCES[source]).toString('base64')}`;
      await page.setContent(
        `<body style="margin:0"><img src="${src}" width="${size}" height="${size}" style="display:block"></body>`,
      );
      await page.locator('img').evaluate((img) => img.decode());
      await page.screenshot({ path: path.join(OUT, name), omitBackground: true });
      await page.close();
    }
    console.log('minimal monochrome icons (SVG + PNG) written to', OUT);
  } finally {
    await browser.close();
  }
} else {
  console.warn('SVG icons written; PNG rendering skipped');
}
