'use strict';
/**
 * What `accessibility-walker` opens, measures and scans with. It needs VIVREAL_REPOS and the kept hq
 * worktree (`_wt/hq-main`), whose guarded opener it uses: every write a page sends is answered with a 403.
 *
 *   const t = require('<this file>')('<work folder>', '<number of this run>');
 *   const view = await t.open('chromium');                          // 1440 by 900
 *   const phone = await t.open('webkit', { width: 390, height: 844, mobile: true });
 *   try { await view.page.goto(address); ... } finally { await t.close(view); }
 *
 * Try it after a change:  node accessibility-tools.cjs --self-test <an empty folder under _ops>
 */
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa']; // the checker's own

const linear = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const luminance = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
/** WCAG's contrast ratio of two colors, each [red, green, blue]. */
const ratio = (one, other) => {
  const [low, high] = [luminance(one), luminance(other)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
};

/* ---- these run in the page ---- */

/** The words' color, size and line boxes, and what lies over them. */
const readWords = (el, pseudo) => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
  const ink = canvas.getContext('2d', { willReadFrequently: true });
  const style = getComputedStyle(el, pseudo || undefined);
  const fill = style.webkitTextFillColor;
  ink.fillStyle = fill && fill !== 'currentcolor' ? fill : style.color;
  ink.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ink.getImageData(0, 0, 1, 1).data;
  let opacity = pseudo ? parseFloat(style.opacity) : 1;
  for (let n = el; n; n = n.parentElement) opacity *= parseFloat(getComputedStyle(n).opacity);

  let boxes;
  if (pseudo) { // a hint stands on the inside of its box: border and padding are not behind it
    const box = el.getBoundingClientRect();
    const own = getComputedStyle(el);
    const inset = (side) => parseFloat(own[`border${side}Width`]) + parseFloat(own[`padding${side}`]);
    const [left, right, top, bottom] = ['Left', 'Right', 'Top', 'Bottom'].map(inset);
    boxes = [{ x: box.x + left, y: box.y + top, width: Math.min(box.width - left - right, 130), height: box.height - top - bottom }];
  } else {
    const range = document.createRange();
    range.selectNodeContents(el);
    boxes = [...range.getClientRects()].filter((x) => x.width > 1 && x.height > 1).slice(0, 12)
      .map((x) => ({ x: x.x, y: x.y, width: x.width, height: x.height }));
  }
  const over = new Set();
  for (const box of boxes) {
    for (const part of [0.1, 0.5, 0.9]) {
      const top = document.elementFromPoint(box.x + box.width * part, box.y + box.height / 2);
      if (top && !el.contains(top) && !top.contains(el)) over.add(`${top.tagName.toLowerCase()} "${(top.innerText || '').trim().slice(0, 30)}"`);
    }
  }
  return {
    words: ((pseudo ? el.placeholder : el.innerText) || '').trim().slice(0, 70),
    color: [r, g, b], alpha: (a / 255) * opacity, size: parseFloat(style.fontSize), weight: Number(style.fontWeight),
    paintedWords: (style.webkitBackgroundClip || style.backgroundClip) === 'text',
    boxes, over: [...over], windowWidth: innerWidth, windowHeight: innerHeight,
  };
};

const hideWords = (el) => {
  el.setAttribute('data-a11y-measured', '');
  const style = Object.assign(document.createElement('style'), { id: 'a11y-measured' });
  style.textContent = '[data-a11y-measured],[data-a11y-measured] *,[data-a11y-measured]::placeholder'
    + '{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;transition:none!important}';
  document.head.append(style);
};
const showWords = (el) => { el.removeAttribute('data-a11y-measured'); document.getElementById('a11y-measured')?.remove(); };

/** The box of what has the focus, and whether something else lies over its middle. */
const readFocus = () => {
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) return null;
  const box = el.getBoundingClientRect();
  const style = getComputedStyle(el);
  const inSight = box.bottom > 0 && box.right > 0 && box.top < innerHeight && box.left < innerWidth;
  const x = (Math.max(0, box.left) + Math.min(innerWidth, box.right)) / 2;
  const y = (Math.max(0, box.top) + Math.min(innerHeight, box.bottom)) / 2;
  const top = inSight ? document.elementFromPoint(x, y) : null;
  const covered = Boolean(top && !el.contains(top) && !top.contains(el));
  return {
    href: el.getAttribute('href') || undefined,
    box: [box.x, box.y, box.width, box.height].map(Math.round),
    inSight,
    covered: covered ? `${top.tagName.toLowerCase()} "${(top.innerText || '').trim().slice(0, 30)}"` : false,
    outline: style.outlineStyle === 'none' ? undefined : `${style.outlineWidth} ${style.outlineColor}`,
    shadow: style.boxShadow === 'none' ? undefined : style.boxShadow.slice(0, 80),
  };
};

/* ---- the tools ---- */

/**
 * @param {string} workFolder where profiles and pictures go; under `$VIVREAL_REPOS/_ops/`
 * @param {string|number} run a number of its own for each run, so no picture writes over another
 */
module.exports = function tools(workFolder, run) {
  if (!process.env.VIVREAL_REPOS) throw new Error('VIVREAL_REPOS is not set');
  if (!workFolder || run === undefined) throw new Error('give the work folder and the number of this run');
  const fromHq = createRequire(path.join(process.env.VIVREAL_REPOS, '_wt', 'hq-main', 'package.json'));
  const playwright = fromHq('@playwright/test');
  const { PNG } = fromHq('pngjs');
  const { contextOptions, openWalkContext, closeWalkContext } = fromHq('./packages/fleet-ops/e2e-local/walk/browsers.js');
  const { redactLine } = fromHq('./packages/fleet-ops/e2e-local/walk/redact.js');
  const { isCounter } = fromHq('./packages/a11y-walker/lib/guard.js');
  const pictures = path.join(workFolder, 'pics');
  fs.mkdirSync(pictures, { recursive: true });
  let opened = 0;

  /** One view, guarded. `view.page` is its page, `view.guardLog` the writes the guard refused. */
  async function open(browser, { width = 1440, height = 900, mobile = false, portalHost = 'none.invalid', profile } = {}) {
    opened += 1;
    const view = { name: browser, allow: [], guardLog: [] }; // allow stays empty: each write it sees gets a 403
    const profileDir = path.join(workFolder, `profile-${profile || `${run}-${opened}-${browser}`}`);
    await openWalkContext({
      playwright, browser, view, profileDir,
      options: contextOptions({ browser, width, height, mobile, env: { BLOCK_SW: '1' } }),
      portalHost, // never leave it out: sign-in would then pass on every host
      log: (name, data) => { if (!/^ads-host/.test(name)) console.log(redactLine({ ev: name, ...data })); },
    });
    await view.context.routeWebSocket(/.*/, () => {}); // the guard does not see web sockets
    await view.context.route((address) => isCounter(address.href), (route) => route.abort()); // nobody is counted as a visitor
    view.profileDir = profile ? null : profileDir; // a named profile is kept, for a second view of the same person
    return view;
  }

  /** Goes offline first, so nothing leaves with the page. The only way to end a view. */
  async function close(view) {
    await closeWalkContext(view.context);
    if (view.profileDir) fs.rmSync(view.profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }

  async function picture(page, name) {
    const file = path.join(pictures, `${run}-${name}.png`);
    await page.screenshot({ path: file });
    return file;
  }

  /**
   * The lowest contrast of some words against what is really drawn behind them. `hint: true` measures the
   * hint in a box. A `void` says why the numbers count for nothing: then clear the way and measure again.
   */
  async function measure(page, locator, name, { hint = false } = {}) {
    const el = locator.first();
    if (!(await el.count())) return { name, void: 'not on the page' };
    await el.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(700);
    const before = await el.evaluate(readWords, hint ? '::placeholder' : null);
    await page.waitForTimeout(400);
    const now = await el.evaluate(readWords, hint ? '::placeholder' : null);
    const shown = await picture(page, name);
    let png;
    try {
      await el.evaluate(hideWords);
      png = PNG.sync.read(await page.screenshot());
    } finally {
      await el.evaluate(showWords);
    }
    const scale = png.width / now.windowWidth;
    let lowest = Infinity;
    let pixels = 0;
    let ground;
    for (const box of now.boxes) {
      for (let y = Math.max(0, Math.floor(box.y * scale)); y < Math.min(png.height, (box.y + box.height) * scale); y += 1) {
        for (let x = Math.max(0, Math.floor(box.x * scale)); x < Math.min(png.width, (box.x + box.width) * scale); x += 1) {
          const at = (y * png.width + x) * 4;
          const behind = [png.data[at], png.data[at + 1], png.data[at + 2]];
          const drawn = behind.map((c, k) => now.color[k] * now.alpha + c * (1 - now.alpha));
          const found = ratio(drawn, behind);
          pixels += 1;
          if (found < lowest) { lowest = found; ground = behind; }
        }
      }
    }
    const large = now.size >= 24 || (now.size >= 18.66 && now.weight >= 700);
    const need = large ? 3 : 4.5;
    const out = { name, words: now.words, need, size: `${now.size}px ${now.weight}`, picture: shown };
    if (now.over.length) return { ...out, void: `covered by ${now.over.join(', ')}` };
    if (before.alpha !== now.alpha || String(before.color) !== String(now.color)) return { ...out, void: 'its color was still changing' };
    if (now.paintedWords) return { ...out, void: 'the words are painted with a picture or a run of colors: look by hand' };
    if (!pixels) return { ...out, void: 'nothing of it was in the window' };
    return { ...out, lowest: Math.floor(lowest * 100) / 100, enough: lowest >= need, color: now.color, alpha: Number(now.alpha.toFixed(2)), ground };
  }

  /** What has the focus: role, name, address, box, whether it can be seen. */
  async function focus(page) {
    let says = 'nothing has the focus';
    try {
      says = (await page.locator(':focus').ariaSnapshot({ timeout: 1000 })).split('\n').slice(0, 2).join(' ').slice(0, 160);
    } catch { /* nothing has it */ }
    return { says, ...(await page.evaluate(readFocus)) };
  }

  /** Presses one key `times` times and notes each stop. A stop that is covered or out of sight gets a picture. */
  async function press(page, times, name, key = 'Tab') {
    const stops = [];
    for (let n = 1; n <= times; n += 1) {
      await page.keyboard.press(key);
      await page.waitForTimeout(150);
      const stop = { n, ...(await focus(page)) };
      if (stop.covered || stop.inSight === false) stop.picture = await picture(page, `${name}-${n}`);
      stops.push(stop);
    }
    return stops;
  }

  /** axe on the page as it stands now, or on one part of it (a CSS selector), with the checker's tags and no trial rules. */
  async function scan(page, part) {
    if (!(await page.evaluate(() => Boolean(window.axe)))) await page.evaluate(fromHq('axe-core').source);
    return page.evaluate(async ({ part: where, tags }) => {
      const found = await window.axe.run(where ? { include: [[where]] } : document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations', 'incomplete'] });
      const short = (list) => list.map((rule) => ({ rule: rule.id, says: rule.help, places: rule.nodes.length, first: rule.nodes[0].target.join(' ') }));
      return { faults: short(found.violations), toJudge: short(found.incomplete) };
    }, { part, tags: TAGS });
  }

  return { open, close, picture, measure, focus, press, scan };
};
module.exports.ratio = ratio;

/* ---- its own test ---- */

const PAGE = `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>test</title><body style="margin:0;background:#fff;font:16px Arial">
<main><h1 style="color:#000">Test</h1>
<p id="under" style="color:#777">Words just under the limit</p>
<p id="enough" style="color:#767676">Words just over the limit</p>
<p id="over" style="color:#000">Words under a sheet</p>
<input id="hint" aria-label="Email" placeholder="you@example.com" style="border:9px solid #999;padding:12px;background:#fff">
<style>#hint::placeholder{color:#767676;opacity:1}</style>
<button id="free">Free</button> <button id="hidden">Hidden</button></main>
<div id="sheet" style="position:absolute;background:#eee">A sheet</div>
<script>
  for (const id of ['over', 'hidden']) {
    const b = document.getElementById(id).getBoundingClientRect();
    const s = document.getElementById('sheet').cloneNode(true); s.removeAttribute('id');
    Object.assign(s.style, { left: b.x + 'px', top: b.y + 'px', width: b.width + 'px', height: b.height + 'px' });
    document.body.append(s);
  }
  document.getElementById('sheet').remove();
  window.sent = fetch('/write', { method: 'POST', body: 'x' }).then((r) => r.status, () => 'failed');
  window.counted = fetch('https://www.clarity.ms/collect', { mode: 'no-cors' }).then(() => 'went out', () => 'stopped');
</script></body></html>`;

async function selfTest(folder) {
  const assert = require('assert/strict');
  const seen = [];
  const server = require('http').createServer((req, res) => {
    seen.push(`${req.method} ${req.url}`);
    res.setHeader('content-type', 'text/html');
    res.end(PAGE);
  });
  await new Promise((ready) => { server.listen(0, '127.0.0.1', ready); });
  try {
    for (const browser of ['chromium', 'webkit', 'firefox']) {
      const t = module.exports(folder, browser);
      const view = await t.open(browser);
      try {
        const { page } = view;
        await page.goto(`http://127.0.0.1:${server.address().port}/`);
        const of = (id, options) => t.measure(page, page.locator(`#${id}`), id, options);
        const [under, enough, over, hint] = [await of('under'), await of('enough'), await of('over'), await of('hint', { hint: true })];
        assert.equal(under.enough, false, `${browser}: #777 on white is 4.47`);
        assert.equal(under.lowest, 4.47);
        assert.equal(enough.enough, true, `${browser}: #767676 on white is 4.54`);
        assert.match(over.void, /covered by div "A sheet"/);
        assert.equal(over.lowest, undefined, 'a void measure gives no number');
        assert.equal(hint.lowest, 4.54, `${browser}: the gray border of the box is not the ground of its hint`);
        const stops = await t.press(page, 3, 'job');
        assert.match(stops[0].says, /textbox "Email"/);
        assert.deepEqual(stops.map((stop) => Boolean(stop.covered)), [false, false, true], `${browser}: the third stop lies under a sheet`);
        assert.ok(fs.existsSync(stops[2].picture), 'and has its picture');
        await page.locator('#free').evaluate((el) => el.focus()); // the test's own page; a walk never does this
        assert.equal((await t.focus(page)).covered, false);
        await page.locator('#hidden').evaluate((el) => el.focus());
        assert.match((await t.focus(page)).covered, /A sheet/);
        assert.deepEqual((await t.scan(page)).faults.map((f) => f.rule), ['color-contrast'], 'the one place under the limit, nothing else');
        await page.locator('h1').evaluate((el) => { el.insertAdjacentHTML('afterend', '<img src="data:,">'); });
        assert.ok((await t.scan(page, 'main')).faults.some((f) => f.rule === 'image-alt'), 'a state that changed is scanned as it stands');
        assert.equal(await page.evaluate(() => window.sent), 403);
        assert.equal(view.guardLog.length > 0, true, 'the guard wrote down the write it refused');
        assert.equal(await page.evaluate(() => window.counted), 'stopped');
      } finally {
        await t.close(view);
      }
      const phone = await t.open(browser, { width: 390, height: 844, mobile: true });
      try {
        await phone.page.goto(`http://127.0.0.1:${server.address().port}/`);
        assert.equal(await phone.page.evaluate(() => window.innerWidth), 390);
      } finally {
        await t.close(phone);
      }
      console.log(`${browser}: as it should be`);
    }
    assert.equal(seen.some((line) => line.startsWith('POST')), false, 'no write reached the server');
    assert.deepEqual(fs.readdirSync(folder).filter((f) => f.startsWith('profile-')), [], 'the profiles are gone');
  } finally {
    server.close();
  }
}

if (require.main === module) {
  const at = process.argv.indexOf('--self-test');
  if (at === -1 || !process.argv[at + 1]) {
    console.error('node accessibility-tools.cjs --self-test <an empty folder under _ops>');
    process.exit(2);
  }
  selfTest(path.resolve(process.argv[at + 1])).then(() => console.log('PASS'), (err) => { console.error(err); process.exitCode = 1; });
}
