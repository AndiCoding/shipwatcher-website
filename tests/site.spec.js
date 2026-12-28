const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { test, expect } = require('@playwright/test');
const { AxeBuilder } = require('@axe-core/playwright');

// The one place in the tests for the repository address. See README.md when it moves.
const REPO = 'https://github.com/AndiCoding/Shipwatcher';
const DMG = `${REPO}/releases/latest/download/Shipwatcher.dmg`;
const OPENING = `${REPO}#download`;

const PUBLIC = path.join(__dirname, '..', 'public');
const read = (file) => fs.readFileSync(path.join(PUBLIC, file));

// Opens the page and collects everything that must stay empty.
async function open(page, url = '/') {
  const seen = { errors: [], requests: [], responses: [] };
  page.on('console', (message) => { if (message.type() === 'error' || message.type() === 'warning') seen.errors.push(message.text()); });
  page.on('pageerror', (error) => seen.errors.push(error.message));
  page.on('request', (request) => seen.requests.push(request.url()));
  // Only the responses, not their contents: a read still going when the test ends would fail it.
  page.on('response', (response) => seen.responses.push(response));
  await page.addInitScript(() => {
    window.violations = [];
    document.addEventListener('securitypolicyviolation', (event) => window.violations.push(`${event.violatedDirective} ${event.blockedURI}`));
  });
  seen.response = await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  return seen;
}

// Opens the page with a clock the test moves, stopped just after the page has loaded.
async function openStopped(page) {
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T12:00:01Z'));
  await open(page);
}

const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// Text-only enlargement: every element's text that many times the size, boxes unchanged.
const doubleText = (page) => page.evaluate(() => {
  const sizes = [...document.querySelectorAll('body, body *')].filter((element) => element instanceof HTMLElement)
    .map((element) => [element, parseFloat(getComputedStyle(element).fontSize)]);
  for (const [element, size] of sizes) element.style.fontSize = `${size * 2}px`;
});

// Lines of text that stick out past either side of the window.
const cutOff = (page) => page.evaluate(() => {
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!node.textContent.trim() || !parent.checkVisibility() || parent.closest('[aria-hidden="true"], script')) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const box of range.getClientRects()) {
      if (box.left < -1 || box.right > document.documentElement.clientWidth + 1) out.push(node.textContent.trim().slice(0, 30));
    }
  }
  return out;
});

const axe = async (page) => {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`);
};

const rowStates = (page) => page.locator('.list li').evaluateAll((all) => all.map((li) => li.dataset.s));
const DONE = ['ok', 'ok', 'ok', 'ok', 'ok'];
const icon = (page) => page.locator('.demo .icon');
const button = (page) => page.locator('.demo button');
const moving = (page) => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);

for (const scheme of ['light', 'dark']) {
  for (const width of [390, 820, 1440]) {
    test.describe(`${scheme} at ${width}px`, () => {
      test.use({ colorScheme: scheme, viewport: { width, height: 900 } });

      test('passes axe for WCAG 2.2 AA while the list runs and when it is done', async ({ page }) => {
        await openStopped(page);
        // Held on the running state. axe needs the clock to move; the paused demo does not.
        await scrollToList(page);
        await expect(button(page)).toHaveText('Pause');
        await button(page).click();
        await page.clock.resume();
        expect(await rowStates(page)).toContain('run');
        expect(await axe(page)).toEqual([]);
        await button(page).click();
        await page.clock.fastForward(9000);
        await expect(button(page)).toHaveText('Replay');
        expect(await axe(page)).toEqual([]);
      });

      test('does not scroll sideways', async ({ page }) => {
        await open(page);
        expect(await sideways(page)).toBe(0);
        expect(await cutOff(page)).toEqual([]);
      });

      test('stays on this site, stores nothing and logs nothing', async ({ page, context, baseURL }) => {
        const seen = await open(page);
        await page.waitForLoadState('networkidle');
        expect(seen.requests.filter((url) => !url.startsWith(baseURL))).toEqual([]);
        expect(await context.cookies()).toEqual([]);
        expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
        expect(await page.evaluate(() => window.violations)).toEqual([]);
        expect(seen.errors).toEqual([]);
      });
    });
  }
}

test('is dark whatever the computer is set to', async ({ page }) => {
  for (const url of ['/', '/404.html']) {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(url);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), url).toBe('rgb(17, 18, 20)');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), url).toBe('dark');
    await expect(page.locator('meta[name="theme-color"]')).toHaveCount(1);
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#111214');
    await expect(page.locator('source, [media]')).toHaveCount(0);
  }
  expect(read('style.css').toString()).not.toMatch(/prefers-color-scheme|light-dark|color-scheme:\s*light/);
});

test('the headline takes two lines on a desktop screen, as designed', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await expect(page.locator('h1')).toHaveText('See if your change works');
  const lines = await page.locator('h1').evaluate((h1) => Math.round(h1.getBoundingClientRect().height / parseFloat(getComputedStyle(h1).lineHeight)));
  expect(lines).toBe(2);
});

test('nothing scrolls sideways at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await open(page);
  expect(await sideways(page)).toBe(0);
  expect(await cutOff(page)).toEqual([]);
});

for (const width of [320, 390, 1440]) {
  test(`text at 200% is not cut off at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page);
    await doubleText(page);
    expect(await sideways(page)).toBe(0);
    expect(await cutOff(page)).toEqual([]);
  });
}

test('the browser\'s own font size setting enlarges the text', async ({ page }) => {
  await open(page);
  const size = () => page.locator('.lead').evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  const before = await size();
  const session = await page.context().newCDPSession(page);
  await session.send('Page.enable');
  await session.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 26 } });
  await page.reload();
  expect(await size()).toBeCloseTo(before * 2, 0);
});

test('the running ring stands out from the dark menu bar', async ({ page }) => {
  await openStopped(page);
  const { ring, bar } = await page.locator('.bar .dot').evaluate((dot) => ({
    // The side of the ring, not only its moving tip.
    ring: getComputedStyle(dot).borderRightColor,
    bar: getComputedStyle(dot.closest('.bar')).backgroundColor,
  }));
  const light = (color) => color.match(/\d+/g).slice(0, 3)
    .map((part) => part / 255).map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4))
    .reduce((sum, part, index) => sum + part * [0.2126, 0.7152, 0.0722][index], 0);
  expect((light(ring) + 0.05) / (light(bar) + 0.05)).toBeGreaterThan(4.5);
});

test('has one heading, landmarks, the features and a described picture', async ({ page }) => {
  await open(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.getByRole('banner')).toHaveCount(1);
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(page.getByRole('contentinfo')).toHaveCount(1);
  await expect(page.locator('h2')).toHaveText(['What it does today', 'Download Shipwatcher']);
  await expect(page.locator('dt')).toHaveText(['GitHub Actions runs', 'All your projects', 'A window for the details', 'Your token', 'Light and dark', 'Open source']);
  await expect(page.locator('dd').last()).toHaveText('The app’s code is on GitHub, under the MIT license');
  await expect(page.locator('dd').last().getByRole('link', { name: 'on GitHub' })).toHaveAttribute('href', REPO);
  await expect(page.getByRole('img', { name: /Shipwatcher in the Mac menu bar/ })).toHaveCount(1);
});

test('shows where the keyboard is, on targets at least 24px high', async ({ page }) => {
  await open(page);
  const stops = await page.locator('a:visible, button:visible').count();
  expect(stops).toBeGreaterThanOrEqual(6);
  for (let i = 0; i < stops; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle)).toBe('solid');
  }
  for (const target of await page.locator('a.cta:visible, button:visible').all()) {
    expect((await target.boundingBox()).height).toBeGreaterThanOrEqual(24);
  }
});

test('has the metadata for search and shared links', async ({ page }) => {
  const title = 'Shipwatcher: see if your change works';
  const description = 'Shipwatcher shows your GitHub Actions runs in the Mac menu bar, so you quickly see what passed and what failed.';
  await open(page);
  await expect(page).toHaveTitle(title);
  const meta = (selector) => page.locator(`head meta${selector}`).getAttribute('content');
  for (const name of ['[name="description"]', '[property="og:description"]', '[name="twitter:description"]']) expect(await meta(name), name).toBe(description);
  for (const name of ['[property="og:title"]', '[name="twitter:title"]']) expect(await meta(name), name).toBe(title);
  expect(await meta('[property="og:image:alt"]')).toContain('See if your change works');
  expect(await meta('[property="og:url"]')).toBe('https://shipwatcher.app/');
  expect(await meta('[property="og:image"]')).toBe('https://shipwatcher.app/images/share.png');
  expect(await meta('[name="twitter:card"]')).toBe('summary_large_image');
});

test('the share picture is 1200 by 630', () => {
  const png = read('images/share.png');
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
});

test('weighs under 300 KB', async ({ page }) => {
  const seen = await open(page);
  await page.waitForLoadState('networkidle');
  const sizes = await Promise.all(seen.responses.map(async (response) => (await response.body()).length));
  const total = sizes.reduce((sum, size) => sum + size, 0);
  console.log(`page weight: ${(total / 1024).toFixed(1)} KB in ${sizes.length} files`);
  expect(total).toBeLessThan(300 * 1024);
});

test('the content policy allows only this site, with nothing inline', () => {
  const config = JSON.parse(read('staticwebapp.config.json'));
  const policy = config.globalHeaders['content-security-policy'];
  expect(policy).toContain("default-src 'none'");
  expect(policy).not.toContain('unsafe');
  for (const file of ['index.html', '404.html']) {
    expect(read(file).toString(), file).not.toMatch(/\sstyle=|<style|<script(?![^>]*\ssrc=)|\son[a-z]+=/);
  }
});

test('links lead somewhere, and GitHub links lead to the app', async ({ page, request }) => {
  const github = [];
  for (const url of ['/', '/404.html']) {
    await page.goto(url);
    const links = await page.locator('a[href], link[href]').evaluateAll((all) => all.map((a) => a.getAttribute('href')));
    for (const href of links) {
      if (href.startsWith('https://github.com')) github.push(href);
      else if (href.startsWith('/')) expect((await request.get(href)).status(), href).toBe(200);
      else expect(href).toBe('https://shipwatcher.app/');
    }
  }
  expect([...new Set(github)].sort()).toEqual([REPO, OPENING, DMG].sort());
});

test('says it is an early version, for which Macs, and how to open it', async ({ page }) => {
  await open(page);
  // All of the text, so a note hidden on this device counts too.
  expect(await page.locator('body').textContent()).not.toMatch(/isn’t out yet|not released yet|can’t be downloaded|Shipwatcher is a Mac app/i);
  const notes = page.locator('.note');
  await expect(notes).toHaveCount(2);
  for (const note of await notes.all()) {
    await expect(note).toContainText('Needs Apple silicon and macOS 14 or later.');
    await expect(note.getByRole('link', { name: 'How to open it' })).toHaveAttribute('href', OPENING);
  }
  await expect(notes.first()).toContainText('Early version.');
});

test('an unknown address gets the 404 page, styled', async ({ page }) => {
  const seen = await open(page, '/no/such/page');
  expect(seen.response.status()).toBe(404);
  await expect(page.locator('h1')).toHaveText('Page not found');
  await expect(page.getByRole('link', { name: 'Go to Shipwatcher' })).toHaveAttribute('href', '/');
  expect(await page.evaluate(() => window.violations)).toEqual([]);
  expect(await page.evaluate(() => getComputedStyle(document.body).marginTop)).toBe('0px');
  expect(await axe(page)).toEqual([]);
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await sideways(page)).toBe(0);
});

const agent = (system) => `Mozilla/5.0 (${system}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36`;
const mac = { text: 'Download for Mac', href: DMG };
const github = { text: 'See it on GitHub', href: REPO };
const devices = [
  { name: 'Mac', system: 'Macintosh; Intel Mac OS X 10_15_7', touch: 0, device: 'mac', want: mac },
  { name: 'Windows', system: 'Windows NT 10.0; Win64; x64', touch: 0, device: 'windows', want: github },
  { name: 'iPhone', system: 'iPhone; CPU iPhone OS 18_0 like Mac OS X', touch: 5, device: 'phone', want: github },
  { name: 'iPad', system: 'Macintosh; Intel Mac OS X 10_15_7', touch: 5, device: 'phone', want: github },
  { name: 'Android', system: 'Linux; Android 15; Pixel 9', touch: 5, device: 'phone', want: github },
  { name: 'Linux', system: 'X11; Linux x86_64', touch: 0, device: 'other', want: mac },
  { name: 'JavaScript off', system: 'Windows NT 10.0; Win64; x64', touch: 0, device: null, want: mac, javaScript: false },
];

for (const { name, system, touch, device, want, javaScript = true } of devices) {
  test.describe(name, () => {
    test.use({ userAgent: agent(system), javaScriptEnabled: javaScript });

    test('shows the right button at the top and at the end', async ({ page }) => {
      await page.addInitScript((points) => Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => points }), touch);
      await page.goto('/');
      const buttons = page.locator('a.cta:visible');
      await expect(buttons).toHaveText([want.text, want.text]);
      for (const cta of await buttons.all()) await expect(cta).toHaveAttribute('href', want.href);
      expect(await page.locator('html').getAttribute('data-device')).toBe(device);
    });
  });
}

const lastRunning = (page) => page.locator('.demo [data-row="2"]');

// Resolves when the browser has next told observers what is on screen, so the page's own has heard too.
const seenByObserver = (page) => lastRunning(page).evaluate((row) => new Promise((resolve) => {
  new IntersectionObserver((entries, observer) => { observer.disconnect(); resolve(); }).observe(row);
}));

async function scrollToList(page) {
  await lastRunning(page).evaluate((row) => row.scrollIntoView({ block: 'center' }));
  await seenByObserver(page);
}

const START = ['run', 'queued', 'run', 'ok', 'ok'];

test.describe('on a phone, where the list is below the first screen', () => {
  test.use({ viewport: { width: 390, height: 664 } });

  test('the demo waits for the list to be seen, then plays once', async ({ page }) => {
    await openStopped(page);
    await seenByObserver(page);
    await expect(button(page)).toHaveText('Play');
    await page.clock.runFor(10000);
    await expect(button(page)).toHaveText('Play');
    expect(await rowStates(page)).toEqual(START);
    await expect(page.locator('.demo [data-row="0"] .age')).toHaveText('2:12');
    expect(await moving(page)).toBe(0);
    await scrollToList(page);
    await expect(button(page)).toHaveText('Pause');
    await page.clock.runFor(8500);
    await expect(button(page)).toHaveText('Replay');
    expect(await rowStates(page)).toEqual(DONE);
    await page.evaluate(() => scrollTo(0, 0));
    await seenByObserver(page);
    await scrollToList(page);
    await page.clock.runFor(1000);
    await expect(button(page)).toHaveText('Replay');
    expect(await rowStates(page)).toEqual(DONE);
  });

  test('pressing Play first works, and coming into view does not start it again', async ({ page }) => {
    await openStopped(page);
    await seenByObserver(page);
    await expect(button(page)).toHaveText('Play');
    // A click that does not scroll, so the list stays out of view.
    await button(page).dispatchEvent('click');
    await expect(button(page)).toHaveText('Pause');
    await page.clock.runFor(2000);
    await button(page).dispatchEvent('click');
    await expect(button(page)).toHaveText('Play');
    const paused = await page.locator('.list').textContent();
    await scrollToList(page);
    await page.clock.runFor(2000);
    await expect(button(page)).toHaveText('Play');
    expect(await page.locator('.list').textContent()).toBe(paused);
  });

  test('the demo still starts with a 32px browser font', async ({ page }) => {
    const session = await page.context().newCDPSession(page);
    await session.send('Page.enable');
    await session.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 26 } });
    await open(page);
    await seenByObserver(page);
    await expect(button(page)).toHaveText('Play');
    await scrollToList(page);
    await expect(button(page)).toHaveText('Pause');
  });

  test('the demo plays at once where the browser cannot tell what is in view', async ({ page }) => {
    await page.addInitScript(() => { delete window.IntersectionObserver; });
    await openStopped(page);
    await expect(button(page)).toHaveText('Pause');
  });
});

const size = (page, selector) => page.locator(selector).first().evaluate((element) => getComputedStyle(element).width);

for (const [font, mark, crane, dot] of [[16, '16px', '22px', '14px'], [32, '32px', '44px', '28px']]) {
  test(`status marks and the crane grow with a ${font}px browser font`, async ({ page }) => {
    const session = await page.context().newCDPSession(page);
    await session.send('Page.enable');
    await session.send('Page.setFontSizes', { fontSizes: { standard: font, fixed: 13 } });
    await open(page);
    expect(await size(page, '.mark')).toBe(mark);
    expect(await size(page, '.brand .crane')).toBe(crane);
    expect(await size(page, '.bar .icon')).toBe(crane);
    expect(await size(page, '.bar .dot')).toBe(dot);
  });
}

test('forced colors leave the gap in the running icon open', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await openStopped(page);
  const { shadow, canvas } = await page.locator('.bar .dot').evaluate((element) => {
    const style = getComputedStyle(element);
    return { shadow: style.boxShadow, canvas: style.backgroundColor };
  });
  expect(shadow).toBe(`${canvas} 0px 0px 0px 2px`);
});

test('focus keeps the corners of the buttons, and rounds text links', async ({ page }) => {
  await open(page);
  const corners = () => page.evaluate(() => getComputedStyle(document.activeElement).borderRadius);
  await page.keyboard.press('Tab');
  expect(await corners()).toBe('7px');
  await page.keyboard.press('Tab');
  expect(await corners()).toBe('3px');
});

test('the green button changes under the pointer', async ({ page }) => {
  await open(page);
  const cta = page.locator('a.cta:visible').first();
  const color = () => cta.evaluate((element) => getComputedStyle(element).backgroundColor);
  const before = await color();
  await cta.hover();
  expect(await color()).not.toBe(before);
});

test('repository names stay whole at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await open(page);
  const lines = await page.locator('.list .repo').evaluateAll((all) => all.map((repo) => Math.round(
    repo.getBoundingClientRect().height / parseFloat(getComputedStyle(repo).lineHeight))));
  expect(lines).toEqual([1, 1, 1, 1, 1]);
});

test('text side by side sits on one baseline', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const off = await page.evaluate(() => {
    // An empty inline box sits on the baseline of the line it is put in.
    const baseline = (element) => {
      const probe = document.createElement('span');
      probe.style.display = 'inline-block';
      element.prepend(probe);
      const y = probe.getBoundingClientRect().bottom;
      probe.remove();
      return y;
    };
    return [['.list li', 'b', '.age'], ['.list > p', ':first-child', ':last-child'], ['.what dl div', 'dt', 'dd']]
      .flatMap(([rows, left, right]) => [...document.querySelectorAll(rows)]
        .map((row) => [rows, Math.abs(baseline(row.querySelector(left)) - baseline(row.querySelector(right)))]))
      .filter(([, difference]) => difference > 1);
  });
  expect(off).toEqual([]);
});

test('the demo button and picture are named for what they show', async ({ page }) => {
  await openStopped(page);
  await expect(button(page)).toHaveText('Pause');
  await expect(button(page)).toHaveAccessibleName('Pause the demo');
  await button(page).click();
  await expect(button(page)).toHaveAccessibleName('Play the demo');
  await button(page).click();
  await page.clock.fastForward(9000);
  await expect(button(page)).toHaveAccessibleName('Replay the demo');
  await expect(page.locator('.demo [role="img"]')).toHaveAccessibleName(
    'Shipwatcher in the Mac menu bar: a list of five runs. The icon turns green when the runs in progress have passed.');
});

test('the demo list says what the design says', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const rows = await page.locator('.list li').evaluateAll((all) => all.map((li) => ['b', '.age', 'small']
    .map((part) => li.querySelector(part).textContent.replace(/\s+/g, ' ').trim())));
  expect(rows).toEqual([
    ['Add order history', '1 min', 'feat/order-history #87 customer-portal'],
    ['Fix focus order in menu', '1 min', 'fix/menu-focus #128 mobile-app'],
    ['Cache product images', '1 min', 'main web-shop'],
    ['Share price rules', '12 min', 'refactor/price-rules #54 shop-api'],
    ['Update payment library', '1 h', 'chore/payment-library #31 billing'],
  ]);
});

test('the demo plays once, ends all green and stands still', async ({ page }) => {
  await openStopped(page);
  await expect(button(page)).toHaveText('Pause');
  await expect(icon(page)).toHaveAttribute('data-s', 'run');
  expect(await rowStates(page)).toEqual(['run', 'queued', 'run', 'ok', 'ok']);
  await page.clock.runFor(7000);
  await expect(icon(page)).toHaveAttribute('data-s', 'ok');
  await expect(button(page)).toHaveText('Pause');
  await page.clock.runFor(1500);
  await expect(button(page)).toHaveText('Replay');
  expect(await rowStates(page)).toEqual(DONE);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await page.clock.runFor(10000);
  await expect(button(page)).toHaveText('Replay');
  expect(await rowStates(page)).toEqual(DONE);
});

test('the demo goes by the clock, so a tab in the background does not fall behind', async ({ page }) => {
  await openStopped(page);
  await expect(button(page)).toHaveText('Pause');
  // One late tick after nine seconds, as in a tab that was not looked at.
  await page.clock.fastForward(9000);
  await expect(button(page)).toHaveText('Replay');
  expect(await rowStates(page)).toEqual(DONE);
});

test('the demo can be paused, played on and replayed', async ({ page }) => {
  await openStopped(page);
  await expect(button(page)).toHaveText('Pause');
  await page.clock.runFor(2000);
  await button(page).click();
  await expect(button(page)).toHaveText('Play');
  expect(await moving(page)).toBe(0);
  const paused = await page.locator('.list').textContent();
  await page.clock.runFor(20000);
  expect(await page.locator('.list').textContent()).toBe(paused);
  await button(page).click();
  await expect(button(page)).toHaveText('Pause');
  await page.clock.runFor(5000);
  await expect(button(page)).toHaveText('Pause');
  await page.clock.runFor(1500);
  await expect(button(page)).toHaveText('Replay');
  await button(page).click();
  await expect(button(page)).toHaveText('Pause');
  expect(await rowStates(page)).toEqual(['run', 'queued', 'run', 'ok', 'ok']);
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the demo never starts by itself, and plays when asked', async ({ page }) => {
    await openStopped(page);
    await expect(button(page)).toHaveText('Replay');
    await page.clock.runFor(10000);
    expect(await rowStates(page)).toEqual(DONE);
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
    await button(page).click();
    await expect(icon(page)).toHaveAttribute('data-s', 'run');
  });
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('shows the finished list and no button', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.list li[data-s="ok"]')).toHaveCount(5);
    await expect(icon(page)).toHaveAttribute('data-s', 'ok');
    await expect(page.locator('.demo button')).toBeHidden();
  });
});

test('forced colors keep each status apart and the buttons in shape', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await openStopped(page);
  const marks = await page.locator('.list li').evaluateAll((all) => all.map((li) => {
    const mark = li.querySelector('.mark');
    const style = getComputedStyle(mark);
    const tick = getComputedStyle(mark.querySelector('svg'));
    return {
      state: li.dataset.s,
      border: `${style.borderTopStyle} ${parseFloat(style.borderTopWidth) > 0}`,
      gap: style.borderLeftColor !== style.borderRightColor,
      tick: tick.display !== 'none' && tick.stroke !== style.backgroundColor,
    };
  }));
  const of = (state) => marks.find((mark) => mark.state === state);
  expect(of('queued').border).toBe('dashed true');
  expect(of('run')).toMatchObject({ border: 'solid true', gap: true, tick: false });
  expect(of('ok').tick).toBe(true);
  const borders = await page.locator('.cta').evaluateAll((all) => all.map((cta) => {
    const style = getComputedStyle(cta);
    return style.borderTopStyle === 'solid' && parseFloat(style.borderTopWidth) >= 1;
  }));
  expect(borders).toEqual([true, true, true, true]);
});

test('the headline and text are read before the picture', async ({ page }) => {
  await open(page);
  expect(await page.evaluate(() => Boolean(document.querySelector('h1')
    .compareDocumentPosition(document.querySelector('.demo')) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
});

test('headings have room above the text below them', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const gaps = await page.evaluate(() => [...document.querySelectorAll('h1, h2')]
    .filter((heading) => heading.nextElementSibling?.tagName === 'P')
    .map((heading) => [heading.tagName, heading.nextElementSibling.getBoundingClientRect().top - heading.getBoundingClientRect().bottom]));
  expect(gaps.map(([tag]) => tag)).toEqual(['H1', 'H2']);
  for (const [tag, gap] of gaps) expect(gap, tag).toBeGreaterThanOrEqual(23.5);
});

test('the tests take a free port unless PORT names one', () => {
  const env = { ...process.env };
  delete env.PORT;
  const config = path.join(__dirname, '..', 'playwright.config.js');
  const url = execFileSync(process.execPath, ['-p', `require(${JSON.stringify(config)}).use.baseURL`], { env }).toString().trim();
  expect(url).toMatch(/^http:\/\/localhost:\d+$/);
  expect(url).not.toBe('http://localhost:4173');
});
