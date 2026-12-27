const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { test, expect } = require('@playwright/test');
const { AxeBuilder } = require('@axe-core/playwright');

// The one place in the tests for the repository address. See README.md when it moves.
const REPO = 'https://github.com/AndiCoding/Shipwatcher';
// Every link on the site leads to the install steps in the app's README.
const INSTALL = `${REPO}#install-update-or-fix`;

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

const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// Every visible line of text that has the crane, a ship, containers or the drawn run list behind it.
async function textOnDrawing(page) {
  await page.setViewportSize({ width: page.viewportSize().width, height: await page.evaluate(() => document.documentElement.scrollHeight) });
  return page.evaluate(() => {
    scrollTo(0, 0);
    const hits = [];
    for (const area of document.querySelectorAll('.harbor-words, .brand')) {
      const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent.trim() || !node.parentElement.checkVisibility()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const box of range.getClientRects()) {
          let found;
          for (let x = box.left; x <= box.right && !found; x += 3) {
            for (let y = box.top + 2; y <= box.bottom - 2 && !found; y += 3) {
              found = document.elementsFromPoint(x, y).find((element) => element.closest('.solid'));
            }
          }
          if (found) hits.push(`"${node.textContent.trim().slice(0, 30)}" on ${found.closest('.solid').getAttribute('class')}`);
        }
      }
    }
    return hits;
  });
}

// Text-only enlargement: every element's text that many times the size, boxes unchanged.
const enlargeText = (page, factor) => page.evaluate((times) => {
  const sizes = [...document.querySelectorAll('body, body *')].filter((element) => element instanceof HTMLElement)
    .map((element) => [element, parseFloat(getComputedStyle(element).fontSize)]);
  for (const [element, size] of sizes) element.style.fontSize = `${size * times}px`;
}, factor);
const doubleText = (page) => enlargeText(page, 2);

// Lines of real text (not the drawings) that stick out past either side of the window.
const cutOff = (page) => page.evaluate(() => {
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!node.textContent.trim() || !parent.checkVisibility() || parent.closest('[aria-hidden="true"], [role="img"], script')) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const box of range.getClientRects()) {
      if (box.left < -1 || box.right > document.documentElement.clientWidth + 1) out.push(node.textContent.trim().slice(0, 30));
    }
  }
  return out;
});

for (const scheme of ['light', 'dark']) {
  for (const width of [390, 820, 1440]) {
    test.describe(`${scheme} at ${width}px`, () => {
      test.use({ colorScheme: scheme, viewport: { width, height: 900 } });

      test('passes axe for WCAG 2.2 AA', async ({ page }) => {
        await open(page);
        const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
        expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
      });

      test('does not scroll sideways or put text on the drawing', async ({ page }) => {
        await open(page);
        expect(await sideways(page)).toBe(0);
        expect(await textOnDrawing(page)).toEqual([]);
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

for (const width of [1181, 1280, 1920, 2560]) {
  for (const scheme of ['light', 'dark']) {
    test(`text is clear of the drawing, ${scheme} at ${width}px`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height: 900 });
      await open(page);
      expect(await sideways(page)).toBe(0);
      expect(await textOnDrawing(page)).toEqual([]);
    });
  }
}

for (const width of [1920, 2560]) {
  test(`the harbor fills a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await open(page);
    for (const part of ['.boom', '.shore', '.sea', '.quay']) {
      const box = await page.locator(part).boundingBox();
      expect(box.x + box.width, `${part} reaches the right edge`).toBeGreaterThanOrEqual(width);
    }
    for (const part of ['.shore', '.sea', '.hull']) {
      expect((await page.locator(part).boundingBox()).x, `${part} reaches the left edge`).toBeLessThanOrEqual(0);
    }
  });
}

test('the headline takes two lines on a desktop screen, as designed', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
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
  await page.emulateMedia({ colorScheme: 'dark' });
  await open(page);
  const { ring, bar } = await page.locator('.menubar .dot.run').first().evaluate((dot) => ({
    // The side of the ring, not only its moving tip.
    ring: getComputedStyle(dot).borderRightColor,
    bar: getComputedStyle(dot.closest('.menubar')).backgroundColor,
  }));
  const light = (color) => color.match(/\d+/g).slice(0, 3)
    .map((part) => part / 255).map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4))
    .reduce((sum, part, index) => sum + part * [0.2126, 0.7152, 0.0722][index], 0);
  expect((light(ring) + 0.05) / (light(bar) + 0.05)).toBeGreaterThan(4.5);
});

test('has one heading, landmarks, captioned tables and the four moments in order', async ({ page }) => {
  await open(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.getByRole('banner')).toHaveCount(1);
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(page.getByRole('contentinfo')).toHaveCount(1);
  await expect(page.getByRole('table', { name: 'Works today' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Not loaded yet' })).toBeVisible();
  await expect(page.locator('ol > li time')).toHaveText(['14:02', '14:03', '14:07', '14:15']);
  await expect(page.getByRole('img', { name: /run list/i })).toHaveCount(1);
});

test('shows where the keyboard is', async ({ page }) => {
  await open(page);
  const links = await page.locator('a').count();
  for (let i = 0; i < links; i++) {
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => ({ tag: document.activeElement.tagName, outline: getComputedStyle(document.activeElement).outlineStyle }));
    expect(focus).toEqual({ tag: 'A', outline: 'solid' });
  }
});

test('has the metadata for search and shared links', async ({ page }) => {
  await open(page);
  await expect(page).toHaveTitle('Shipwatcher: close the pipeline tabs');
  const meta = (selector) => page.locator(`head meta${selector}`).getAttribute('content');
  expect(await meta('[name="description"]')).toContain('All the projects you work on');
  expect(await meta('[property="og:url"]')).toBe('https://shipwatcher.app/');
  expect(await meta('[property="og:image"]')).toBe('https://shipwatcher.app/images/share.png');
  expect(await meta('[property="og:title"]')).toBeTruthy();
  expect(await meta('[name="twitter:card"]')).toBe('summary_large_image');
  await expect(page.locator('head meta[name="theme-color"]')).toHaveCount(2);
});

for (const scheme of ['light', 'dark']) {
  test(`the run list picture loads in ${scheme}, sharp on a Retina screen and described`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await open(page);
    const picture = page.locator('.run-list img');
    await expect(picture).toHaveAttribute('alt', /run list.*failed/i);
    const shown = await picture.evaluate((img) => img.decode().then(() => ({ src: img.currentSrc, real: img.naturalWidth, width: img.offsetWidth })));
    expect(shown.src).toContain(`/images/run-list-${scheme}.png`);
    expect(shown.width).toBeGreaterThan(0);
    expect(shown.real).toBeGreaterThanOrEqual(shown.width * 2);
  });
}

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
    expect(read(file).toString(), file).not.toMatch(/\sstyle=|<style|<script(?![^>]*\ssrc=)/);
  }
});

test('links lead somewhere, and every GitHub link goes to the install steps', async ({ page, request }) => {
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
  expect(github.length).toBeGreaterThan(0);
  expect([...new Set(github)]).toEqual([INSTALL]);
});

test('says an early version is out, and both buttons lead to the install steps', async ({ page }) => {
  await open(page);
  // All of the text, so a note hidden on this device counts too.
  expect(await page.locator('body').textContent()).not.toMatch(/isn’t out yet|not released yet|can’t be downloaded/i);
  const buttons = page.locator('a.cta');
  await expect(buttons).toHaveText(['Install on your Mac', 'Install on your Mac']);
  for (const button of await buttons.all()) await expect(button).toHaveAttribute('href', INSTALL);
});

test('an unknown address gets the 404 page, styled', async ({ page }) => {
  const seen = await open(page, '/no/such/page');
  expect(seen.response.status()).toBe(404);
  await expect(page.locator('h1')).toHaveText('Page not found');
  expect(await page.evaluate(() => window.violations)).toEqual([]);
  expect(await page.evaluate(() => getComputedStyle(document.body).marginTop)).toBe('0px');
});

const MAC = 'Starts with GitHub Actions on the Mac. GitLab, Bitbucket and Windows are planned.';
const WINDOWS = 'Starts with GitHub Actions on the Mac. A Windows app, GitLab and Bitbucket are planned.';
const PHONE = 'Shipwatcher is an app for your computer. It starts with GitHub Actions on the Mac. GitLab, Bitbucket and Windows are planned.';
const agent = (system) => `Mozilla/5.0 (${system}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36`;
const devices = [
  { name: 'Mac', system: 'Macintosh; Intel Mac OS X 10_15_7', touch: 0, device: 'mac', note: MAC },
  { name: 'Windows', system: 'Windows NT 10.0; Win64; x64', touch: 0, device: 'windows', note: WINDOWS },
  { name: 'iPhone', system: 'iPhone; CPU iPhone OS 18_0 like Mac OS X', touch: 5, device: 'phone', note: PHONE },
  { name: 'iPad', system: 'Macintosh; Intel Mac OS X 10_15_7', touch: 5, device: 'phone', note: PHONE },
  { name: 'Android', system: 'Linux; Android 15; Pixel 9', touch: 5, device: 'phone', note: PHONE },
  { name: 'Linux', system: 'X11; Linux x86_64', touch: 0, device: 'other', note: MAC },
  { name: 'JavaScript off', system: 'Windows NT 10.0; Win64; x64', touch: 0, device: null, note: MAC, javaScript: false },
];

for (const { name, system, touch, device, note, javaScript = true } of devices) {
  test.describe(name, () => {
    test.use({ userAgent: agent(system), javaScriptEnabled: javaScript });

    test('shows exactly its own note', async ({ page }) => {
      await page.addInitScript((points) => Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => points }), touch);
      await page.goto('/');
      await expect(page.locator('[data-note]:visible')).toHaveCount(1);
      await expect(page.locator('[data-note]:visible')).toHaveText(note);
      expect(await page.locator('html').getAttribute('data-device')).toBe(device);
    });
  });
}

for (const width of [320, 390, 641, 768, 1024, 1440]) {
  for (const factor of [1, 1.25, 1.5, 2]) {
    test(`the 14:07 list is whole with text at ${factor * 100}% at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page);
      await enlargeText(page, factor);
      expect(await page.locator('.big .mac').evaluate((card) => {
        const edge = card.getBoundingClientRect();
        const walker = document.createTreeWalker(card.querySelector('.list'), NodeFilter.SHOW_TEXT);
        const cut = [];
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const box of range.getClientRects()) {
            if (box.bottom > edge.bottom + 1 || box.right > edge.right + 1 || box.left < edge.left - 1) cut.push(node.textContent.trim());
          }
        }
        return cut;
      })).toEqual([]);
    });
  }
}

// The narrow layout. Arial stands in for Android, Verdana for a wider fallback still.
for (const width of [320, 360, 375, 390, 768, 820, 1180]) {
  test(`the crane starts below the text at ${width}px, with every note, font and text size`, async ({ page }) => {
    test.slow();
    for (const factor of [1, 2]) {
      for (const font of [null, 'Arial', 'Verdana']) {
        for (const device of ['mac', 'windows', 'phone']) {
          const name = `${device} note, ${font || 'own font'}, ${factor * 100}%`;
          await page.setViewportSize({ width, height: 900 });
          await open(page);
          await page.evaluate(([note, family]) => {
            document.documentElement.dataset.device = note;
            if (family) document.documentElement.style.setProperty('--text', family);
          }, [device, font]);
          if (factor > 1) await enlargeText(page, factor);
          expect(await textOnDrawing(page), name).toEqual([]);
          const room = await page.evaluate(() => document.querySelector('.quay-crane').getBoundingClientRect().top
            - document.querySelector('.harbor-words').getBoundingClientRect().bottom);
          expect(room, name).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });
}

for (const width of [320, 390, 641, 820, 1024, 1440, 2560]) {
  for (const factor of [1, 2]) {
    test(`every editor window runs past its card at ${width}px, text at ${factor * 100}%`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page);
      if (factor > 1) await enlargeText(page, factor);
      await page.setViewportSize({ width, height: await page.evaluate(() => document.documentElement.scrollHeight) });
      expect(await page.locator('.mac').evaluateAll((cards) => cards.map((card) => {
        const { left, bottom } = card.getBoundingClientRect();
        return document.elementsFromPoint(left + 118, bottom - 2).some((element) => element.closest('.editor'));
      }))).toEqual([true, true, true, true]);
    });
  }
}

test('the buttons keep a shape in forced colors', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await open(page);
  const borders = await page.locator('.cta').evaluateAll((all) => all.map((cta) => {
    const style = getComputedStyle(cta);
    return style.borderTopStyle === 'solid' && parseFloat(style.borderTopWidth) >= 1;
  }));
  expect(borders).toEqual([true, true]);
});

test('the headline and text are read before the picture', async ({ page }) => {
  await open(page);
  expect(await page.evaluate(() => Boolean(document.querySelector('.harbor-words')
    .compareDocumentPosition(document.querySelector('.run-list img')) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
});

// The rows as they read in public/images/run-list-*.png.
test('the 14:07 list says what the real run list says', async ({ page }) => {
  await open(page);
  const rows = await page.locator('.list li').evaluateAll((all) => all.map((li) => ['b', '.age', 'small']
    .map((part) => li.querySelector(part).textContent.replace(/\s+/g, ' ').trim())));
  expect(rows).toEqual([
    ['Cache product images', '1 min', 'deploy failed main web-shop'],
    ['Share price rules', '12 min', 'refactor/price-rules #54 shop-api'],
  ]);
});

test('says which Macs the app is for', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('row', { name: /The Mac app/ }).locator('td'))
    .toHaveText('For Macs with Apple silicon and macOS 14 or later. Early version');
});

test('headings have room above the text below them', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const gaps = await page.evaluate(() => [...document.querySelectorAll('h1, h2')]
    .filter((heading) => heading.nextElementSibling?.tagName === 'P')
    .map((heading) => [heading.tagName, heading.nextElementSibling.getBoundingClientRect().top - heading.getBoundingClientRect().bottom]));
  expect(gaps.map(([tag]) => tag)).toEqual(['H1', 'H2', 'H2']);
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
