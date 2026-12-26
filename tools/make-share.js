// Renders public/images/share.png (1200x630) from the page itself. Run: npm run share
const path = require('node:path');
const { spawn } = require('node:child_process');
const { chromium } = require('@playwright/test');

const port = 4174;
const server = spawn(process.execPath, [path.join(__dirname, '..', 'tests', 'server.js')], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] });

(async () => {
  await new Promise((resolve, reject) => { server.stdout.once('data', resolve); server.once('exit', () => reject(new Error('server did not start'))); });
  const browser = await chromium.launch({ channel: 'chrome' });
  // 1800x945 is exactly the shape of 1200x630 and holds the whole height of the harbor.
  const page = await browser.newPage({ viewport: { width: 1800, height: 945 }, deviceScaleFactor: 2 / 3, colorScheme: 'light' });
  await page.goto(`http://localhost:${port}/`);
  await page.evaluate(async () => {
    for (const element of document.querySelectorAll('.lead, .cta, .note')) element.style.display = 'none';
    const set = (selector, styles) => Object.assign(document.querySelector(selector).style, styles);
    set('h1', { fontSize: '134px', width: '640px' });
    set('.harbor-words', { paddingTop: '190px', maxWidth: '620px' });
    set('.brand', { fontSize: '44px', paddingTop: '32px', gap: '18px' });
    set('.brand .crane', { width: '54px', height: '54px' });
    await document.fonts.ready;
  });
  await page.screenshot({ path: path.join(__dirname, '..', 'public', 'images', 'share.png') });
  await browser.close();
  console.log('STATUS: OK public/images/share.png');
})().catch((error) => { console.error(error); console.log('STATUS: FAILED'); process.exitCode = 1; }).finally(() => server.kill());
