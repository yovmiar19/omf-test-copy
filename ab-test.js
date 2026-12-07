// A/B test: original vs TEST copy (fast boat) — 60s idle each, fresh profile.
// Reads the game's own debug hook window.ufoDebug.state() (coins, earned,
// rate, gemRate, store, animals). Run: node ab-test.js
const { chromium } = require('playwright-core');

const CHROME = '/home/hatch/.cache/ms-playwright/chromium-1148/chrome-linux/chrome';

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const results = {};
  for (const [name, url] of [['orig', 'http://localhost:8901/'], ['test', 'http://localhost:8902/']]) {
    const ctx = await browser.newContext({ viewport: { width: 420, height: 800 } });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') console.log(`[${name}] console error:`, m.text().slice(0, 200)); });
    await page.goto(url, { waitUntil: 'load', timeout: 30000 });
    await page.waitForTimeout(3000);
    const hasDebug = await page.evaluate(() => !!window.ufoDebug);
    console.log(`[${name}] ufoDebug present:`, hasDebug);
    if (!hasDebug) {
      await page.screenshot({ path: `/tmp/omf-ab-${name}-noload.png` });
      console.log(`[${name}] NO DEBUG HOOK — screenshot saved, skipping`);
      await ctx.close();
      continue;
    }
    const t0 = await page.evaluate(() => { const s = window.ufoDebug.state(); return { coins: s.coins, earned: s.earned, rate: s.rate, gemRate: s.gemRate, store: s.store, storeCoin: s.storeCoin, animals: s.animals, mode: s.mode }; });
    console.log(`[${name}] t=0s`, JSON.stringify(t0));
    // A few taps on the canvas (not on the ship) to trigger turbo, like a player.
    for (let i = 0; i < 5; i++) {
      await page.mouse.click(210, 600);
      await page.waitForTimeout(400);
    }
    await page.waitForTimeout(60000);
    const t60 = await page.evaluate(() => { const s = window.ufoDebug.state(); return { coins: s.coins, earned: s.earned, rate: s.rate, gemRate: s.gemRate, store: s.store, storeCoin: s.storeCoin, animals: s.animals, mode: s.mode }; });
    console.log(`[${name}] t=60s`, JSON.stringify(t60));
    await page.screenshot({ path: `/tmp/omf-ab-${name}.png` });
    results[name] = { t0, t60 };
    await ctx.close();
  }
  await browser.close();
  const o = results.orig, t = results.test;
  if (o && t) {
    const oc = o.t60.coins - o.t0.coins, tc = t.t60.coins - t.t0.coins;
    console.log('--- RESULT ---');
    console.log(`orig coins in 60s: ${oc} (rate ~${o.t60.rate})`);
    console.log(`test coins in 60s: ${tc} (rate ~${t.t60.rate})`);
    console.log(`speedup: ${oc > 0 ? (tc / oc).toFixed(2) + 'x' : 'n/a (orig earned 0)'}`);
  }
})().catch((e) => { console.error('AB TEST FAILED:', e.message); process.exit(1); });
