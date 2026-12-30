// Renders public/images/share.png (1200x630) from the page itself. Run: npm run share
const path = require('node:path');
const { spawn } = require('node:child_process');
const { chromium } = require('@playwright/test');

const port = 4174;
const server = spawn(process.execPath, [path.join(__dirname, '..', 'tests', 'server.js')], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] });

(async () => {
  await new Promise((resolve, reject) => { server.stdout.once('data', resolve); server.once('exit', () => reject(new Error('server did not start'))); });
  const browser = await chromium.launch({ channel: 'chrome' });
  // Reduced motion, so the page shows the finished run list.
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' });
  await page.goto(`http://localhost:${port}/`);
  // The content policy blocks added style sheets, so the layout is set on the elements.
  await page.evaluate(async () => {
    const set = (selector, styles) => { for (const element of document.querySelectorAll(selector)) Object.assign(element.style, styles); };
    set('.lead, .actions, .cta, .note, .what, .band, .later, .top-nav, footer', { display: 'none' });
    set('.site-head', { borderBottom: 'none', padding: '0' });
    set('.brand', { fontSize: '34px', gap: '16px', padding: '44px 0 0' });
    set('.brand .crane', { width: '46px', height: '46px' });
    set('.story', { padding: '12px 0 0', gap: '40px', gridTemplateColumns: 'minmax(0, 1fr) 440px' });
    set('h1', { fontSize: '112px' });
    set('.demo', { zoom: '1.1' });
    await document.fonts.ready;
  });
  await page.screenshot({ path: path.join(__dirname, '..', 'public', 'images', 'share.png') });
  await browser.close();
  console.log('STATUS: OK public/images/share.png');
})().catch((error) => { console.error(error); console.log('STATUS: FAILED'); process.exitCode = 1; }).finally(() => server.kill());
