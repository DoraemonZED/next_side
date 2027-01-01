/* Repeatable production-mode smoke test. Run against an isolated local
 * instance with a populated blog index and a test database. */
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer-core');
const base = process.env.PERF_BASE_URL || 'http://127.0.0.1:18445';
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(base).hostname), 'Use a local test instance (article views are counted).');
const article = process.env.PERF_ARTICLE || '/blog/agent-development/agent-loop/';
(async () => {
  const browser = await puppeteer.launch({
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
    args: ['--enable-unsafe-swiftshader', '--no-proxy-server'],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await page.setCacheEnabled(false);
    const cdp = await page.createCDPSession();
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 80, downloadThroughput: 500000, uploadThroughput: 250000 });
    await page.evaluateOnNewDocument(() => {
      window.perfCheck = { draws: 0, lcp: 0, longMs: 0, masks: 0 };
      new PerformanceObserver(list => { for (const e of list.getEntries()) window.perfCheck.lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver(list => { for (const e of list.getEntries()) window.perfCheck.longMs += e.duration; }).observe({ type: 'longtask', buffered: true });
      const draw = WebGLRenderingContext.prototype.drawArrays;
      WebGLRenderingContext.prototype.drawArrays = function (...args) { window.perfCheck.draws++; return draw.apply(this, args); };
      new MutationObserver(() => { if (document.querySelector('[aria-label="页面切换中"]')) window.perfCheck.masks++; })
        .observe(document, { childList: true, subtree: true });
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const load = async (route, ready) => {
      const response = await page.goto(base + route, { waitUntil: 'load' });
      assert.equal(response.status(), 200);
      await page.waitForSelector(ready);
      await new Promise(r => setTimeout(r, 1200));
      return page.evaluate(async () => {
        const before = window.perfCheck.draws;
        await new Promise(r => setTimeout(r, 1000));
        return {
          loadMs: Math.round(performance.getEntriesByType('navigation')[0].loadEventEnd),
          lcpMs: Math.round(window.perfCheck.lcp),
          longTaskMs: Math.round(window.perfCheck.longMs),
          drawsPerSecond: window.perfCheck.draws - before,
          jsCssBytes: performance.getEntriesByType('resource')
            .filter(e => e.name.includes('/_next/static/') && /\.(js|css)$/.test(new URL(e.name).pathname))
            .reduce((n, e) => n + e.transferSize, 0),
        };
      });
    };
    const home = await load('/', '#hero-title');
    assert.ok(home.drawsPerSecond <= 35, 'Idle mobile homepage must not draw at full refresh rate');
    await page.click('.hero-actions a');
    await page.waitForSelector('.blog-post-card');
    await page.waitForFunction(() => !document.querySelector('[aria-label="页面切换中"]'));
    assert.ok(await page.evaluate(() => window.perfCheck.masks > 0), 'Intentional page transition must remain visible');
    const reading = await load(article, '.article-markdown');
    assert.ok(reading.jsCssBytes < 450 * 1024, 'Guest article bundle unexpectedly includes heavy editing/rendering code');
    assert.ok(reading.drawsPerSecond <= 7, 'Mobile starfield twinkles must stay at the low-framerate reading budget');
    assert.ok(await page.$('.article-markdown h2, .article-markdown h3'), 'Server-rendered article must contain its body');
    assert.equal(await page.$('.article-editor__content'), null);
    await page.goBack({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.blog-feed');
    await page.goto(base + '/llm-learning/', { waitUntil: 'load' });
    assert.ok(await page.$('h1'), 'Independent course entry must work');
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ home, reading, passed: true }, null, 2));
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
