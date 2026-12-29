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

/**
 * The words that somebody can see in `el`, one part for each piece of text: its color, size and lines, each
 * line cut to what the page shows of it. `hint`: the hint in a box instead.
 */
const readWords = (el, hint) => {
  const fillOf = (style) => (style.webkitTextFillColor && style.webkitTextFillColor !== 'currentcolor' ? style.webkitTextFillColor : style.color);
  const up = function* (from) { for (let n = from; n && n !== document.body; n = n.parentElement) yield n; };
  /** What is left of a line after every box around it that hides what sticks out. */
  const cut = (line, from) => {
    let { left, top, right, bottom } = line;
    let escapes = false; // something placed absolutely is not cut by a box that is not placed itself
    for (const n of up(from)) {
      const style = getComputedStyle(n);
      const box = n.getBoundingClientRect();
      if (!(escapes && style.position === 'static') && style.display !== 'inline') {
        escapes = false;
        if (style.overflowX !== 'visible') {
          const dots = (style.textOverflow === 'ellipsis' && right > box.right) || !['none', undefined].includes(style.webkitLineClamp);
          left = Math.max(left, box.left);
          right = Math.min(right, box.right - (dots ? 2 * parseFloat(style.fontSize) : 0)); // nothing is painted behind the three dots
        }
        if (style.overflowY !== 'visible') { top = Math.max(top, box.top); bottom = Math.min(bottom, box.bottom); }
      }
      if (style.position === 'fixed') break;
      if (style.position === 'absolute') escapes = true;
    }
    return { x: left, y: top, width: right - left, height: bottom - top };
  };
  const parts = [];
  const leftOut = [];
  const add = (from, words, lines, style, more) => {
    const boxes = lines.filter((x) => x.width > 2 && x.height > 4);
    const seen = [...up(from)].reduce((all, n) => all * parseFloat(getComputedStyle(n).opacity), 1);
    if (!boxes.length || !seen || style.visibility !== 'visible') { leftOut.push(words.slice(0, 40)); return; }
    parts.push({
      from, words, boxes, seen, color: fillOf(style), size: parseFloat(style.fontSize), weight: Number(style.fontWeight),
      painted: [...up(from)].some((n) => (getComputedStyle(n).webkitBackgroundClip || getComputedStyle(n).backgroundClip) === 'text'),
      picture: getComputedStyle(from).backgroundImage, ...more,
    });
  };
  if (hint) { // it stands on the inside of its box: border and padding are not behind it
    if (el.placeholder && !el.value) {
      const style = getComputedStyle(el, '::placeholder');
      const own = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      const [left, right, top, bottom] = ['Left', 'Right', 'Top', 'Bottom'].map((side) => parseFloat(own[`border${side}Width`]) + parseFloat(own[`padding${side}`]));
      const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      canvas.font = `${own.fontWeight} ${own.fontSize} ${own.fontFamily}`;
      const width = Math.min(box.width - left - right, canvas.measureText(el.placeholder).width);
      const height = Math.min(box.height - top - bottom, 1.6 * parseFloat(style.fontSize));
      canvas.fillStyle = fillOf(style);
      canvas.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
      add(el, el.placeholder, [cut({ left: box.left + left, top: box.top + top, right: box.left + left + width, bottom: box.top + top + height }, el)], style,
        { byBackground: true, color: `rgba(${r}, ${g}, ${b}, ${(a / 255) * parseFloat(style.opacity)})` });
    }
  } else {
    const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const node = texts.currentNode;
      const from = node.parentElement;
      if (!node.data.trim() || getComputedStyle(from).display === 'none') continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const style = getComputedStyle(from);
      // WebKit paints nothing behind words that stand straight in a button, or that cannot be selected.
      const byBackground = from.matches('button') || (style.webkitUserSelect || style.userSelect) === 'none';
      add(from, node.data.trim(), [...range.getClientRects()].map((line) => cut(line, from)), style, { byBackground, node });
    }
  }
  window[Symbol.for('a11y-parts')] = parts;
  const lies = new Set();
  for (const { boxes } of parts) {
    for (const box of boxes) {
      for (const at of [0.1, 0.5, 0.9]) {
        const top = document.elementFromPoint(box.x + box.width * at, box.y + box.height / 2);
        if (top && !el.contains(top) && !top.contains(el)) lies.add(`${top.tagName.toLowerCase()} "${(top.innerText || '').trim().slice(0, 30)}"`);
      }
    }
  }
  return {
    parts: parts.map(({ from, node, picture, ...rest }) => rest), leftOut, lies: [...lies],
    outside: parts.some(({ boxes }) => boxes.some((x) => x.x < -1 || x.y < -1 || x.x + x.width > innerWidth + 1 || x.y + x.height > innerHeight + 1)),
    windowWidth: innerWidth,
  };
};

/**
 * Takes the words out of the picture and paints the ground behind each part: `ink` in the color of its words,
 * `probe` in a color that no page has, `ground` not at all. No `how`: everything as it was. The browser itself
 * lays every see-through layer over it, so nothing has to be reckoned. Says whether the words are gone.
 */
const paint = async (el, how) => {
  const key = Symbol.for('a11y-sheet');
  document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== window[key]); // a page's own rules may forbid a <style>
  const parts = window[Symbol.for('a11y-parts')];
  parts.forEach((part, n) => { CSS.highlights.delete(`a11y-${n}`); part.from.removeAttribute('data-a11y-part'); });
  if (!how) { el.removeAttribute('data-a11y-words'); return true; }
  el.setAttribute('data-a11y-words', '');
  const all = '[data-a11y-words][data-a11y-words]';
  const rules = [`${all},${all} *,${all}::placeholder{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;transition:none!important}`];
  parts.forEach((part, n) => {
    const color = { ink: part.color, probe: 'rgb(255, 0, 255)' }[how];
    if (!color) return;
    if (part.byBackground) {
      part.from.setAttribute('data-a11y-part', n);
      rules.push(`[data-a11y-part="${n}"][data-a11y-part]{background-image:linear-gradient(${color},${color})${part.picture === 'none' ? '' : `,${part.picture}`}!important}`);
    } else {
      const range = document.createRange();
      range.selectNodeContents(part.node);
      CSS.highlights.set(`a11y-${n}`, new Highlight(range));
      rules.push(`::highlight(a11y-${n}){color:transparent!important;background-color:${color}!important}`);
    }
  });
  window[key] = new CSSStyleSheet();
  window[key].replaceSync(rules.join('\n'));
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, window[key]];
  await new Promise((drawn) => { requestAnimationFrame(() => requestAnimationFrame(drawn)); }); // WebKit pictures the frame before
  return parts.every(({ from, node }) => !node || getComputedStyle(from).webkitTextFillColor === 'rgba(0, 0, 0, 0)');
};

/** The box of what has the focus, and whether something else lies over its middle. Never what stands in a box. */
const readFocus = () => {
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) return null;
  const box = el.getBoundingClientRect();
  const inSight = box.bottom > 0 && box.right > 0 && box.top < innerHeight && box.left < innerWidth;
  const x = (Math.max(0, box.left) + Math.min(innerWidth, box.right)) / 2;
  const y = (Math.max(0, box.top) + Math.min(innerHeight, box.bottom)) / 2;
  const top = inSight ? document.elementFromPoint(x, y) : null;
  const covered = Boolean(top && !el.contains(top) && !top.contains(el));
  const isBox = el.matches('input, textarea, select') || el.isContentEditable;
  return {
    text: isBox ? undefined : (el.innerText || '').trim().slice(0, 60) || undefined,
    filled: isBox ? Boolean(el.isContentEditable ? el.innerText.trim() : el.value) : undefined,
    href: el.getAttribute('href') || undefined,
    box: [box.x, box.y, box.width, box.height].map(Math.round),
    inSight,
    covered: covered ? `${top.tagName.toLowerCase()} "${(top.innerText || '').trim().slice(0, 30)}"` : false,
  };
};

/** All that a ring could be drawn with, on the thing itself and on the two boxes around it. */
const readLook = (el) => {
  const look = (n, pseudo) => {
    const style = getComputedStyle(n, pseudo);
    return [style.outlineStyle === 'none' ? '' : `${style.outlineWidth} ${style.outlineColor}`, style.boxShadow, style.borderColor,
      style.borderWidth, style.backgroundColor, style.color, style.textDecorationLine, style.opacity, style.transform];
  };
  const around = [el, el.parentElement, el.parentElement?.parentElement].filter(Boolean);
  return JSON.stringify([around.map((n) => look(n)), look(el, '::before'), look(el, '::after')]);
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
  const { redact, redactLine } = fromHq('./packages/fleet-ops/e2e-local/walk/redact.js');
  const { isCounter } = fromHq('./packages/a11y-walker/lib/guard.js');
  const pictures = path.join(workFolder, 'pics');
  fs.mkdirSync(pictures, { recursive: true });
  let opened = 0;

  /** One view, guarded. `view.page` is its page, `view.guardLog` the writes the guard refused. */
  async function open(browser, { width = 1440, height = 900, mobile = false, portalHost = 'none.invalid', profile } = {}) {
    opened += 1;
    const view = { name: browser, allow: [], guardLog: [] }; // allow stays empty: each write it sees gets a 403
    const profileDir = path.join(workFolder, `profile-${profile || `${run}-${opened}`}-${browser}`);
    await openWalkContext({
      playwright, browser, view, profileDir,
      options: contextOptions({ browser, width, height, mobile, env: { BLOCK_SW: '1' } }),
      portalHost, // never leave it out: sign-in would then pass on every host
      log: (name, data) => { if (!/^ads-host/.test(name)) console.log(redactLine({ ev: name, ...data })); },
    });
    await view.context.routeWebSocket(/.*/, () => {}); // the guard does not see web sockets
    await view.context.route((address) => isCounter(address.href), (route) => route.abort()); // nobody is counted as a visitor; not in guardLog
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
   * The lowest contrast of some words against what is really drawn behind them, out of every piece of text in
   * the element. `hint: true` measures the hint in a box. A `void` says why there is no number: then clear the
   * way, or judge from the picture. `leftOut` names words that nobody sees (a screen reader may say them).
   */
  async function measure(page, locator, name, { hint = false } = {}) {
    const el = locator.first();
    if (!(await el.count())) return { name, void: 'not on the page' };
    await el.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(700);
    const still = (read) => JSON.stringify(read.parts.map((part) => [part.color, part.seen, part.boxes]));
    const before = await el.evaluate(readWords, hint);
    await page.waitForTimeout(400);
    const now = await el.evaluate(readWords, hint);
    const out = { name, words: now.parts.map((part) => part.words).join(' ').slice(0, 70), picture: await picture(page, name) };
    if (now.leftOut.length) out.leftOut = now.leftOut.slice(0, 5);
    const none = (why) => redact({ ...out, void: why });
    if (!now.parts.length) return none(hint ? 'no hint to be seen: the box has none, or is filled' : 'no words to be seen in it');
    if (now.parts.some((part) => part.painted)) return none('the words are painted with a picture or a run of colors: judge from the picture');
    if (now.outside) return none('part of the words lies outside the window: measure a smaller piece');
    if (still(before) !== still(now)) return none('it was still moving, or its color was still changing');

    const shots = [];
    let gone = true;
    try {
      for (const how of ['ground', 'ink', 'probe', 'ground']) {
        gone = (await el.evaluate(paint, how)) && gone;
        shots.push(PNG.sync.read(await page.screenshot()));
      }
    } finally {
      await el.evaluate(paint, null);
    }
    if (!gone) return none('its words could not be taken out of the picture: judge from the picture');
    const [ground, ink, probe, again] = shots;
    const scale = ground.width / now.windowWidth;
    const at = (png, spot) => [...png.data.subarray(spot, spot + 3)];
    const same = (one, other) => one.every((c, k) => Math.abs(c - other[k]) <= 3);
    let worst;
    for (const part of now.parts) {
      const need = part.size >= 24 || (part.size >= 18.66 && part.weight >= 700) ? 3 : 4.5;
      const which = `"${part.words.slice(0, 30)}"`;
      let pixels = 0;
      let unseen = 0;
      for (const box of part.boxes) { // a pixel in from each side, and only as high as letters are
        for (let y = Math.ceil((box.y + box.height * 0.15) * scale); y < Math.min(ground.height, (box.y + box.height * 0.85) * scale - 1); y += 1) {
          for (let x = Math.max(0, Math.ceil(box.x * scale) + 1); x < Math.min(ground.width, (box.x + box.width) * scale - 1); x += 1) {
            const spot = (y * ground.width + x) * 4;
            const behind = at(ground, spot);
            if (!same(behind, at(again, spot))) return none('what lies behind the words moves: judge from the picture');
            pixels += 1;
            if (same(behind, at(probe, spot))) { unseen += 1; continue; }
            const drawn = at(ink, spot);
            const found = ratio(drawn, behind);
            if (!worst || found / need < worst.lowest / worst.need) worst = { lowest: found, need, size: `${part.size}px ${part.weight}`, color: drawn, ground: behind, part: part.words };
          }
        }
      }
      if (!pixels) return none(`${which} is too small to measure: judge from the picture`);
      if (unseen > pixels / 100) return none(`${which} is covered${now.lies.length ? ` by ${now.lies.join(', ')}` : ', or too see-through to be seen'}`);
    }
    if (now.parts.length === 1) delete worst.part; else worst.part = worst.part.slice(0, 40);
    return redact({ ...out, ...worst, lowest: Math.floor(worst.lowest * 100) / 100, enough: worst.lowest >= worst.need });
  }

  /** What has the focus: role, name, address, box, whether it can be seen. What was typed is never given back. */
  async function focus(page) {
    let says = 'nothing has the focus';
    try {
      const [line] = (await page.locator(':focus').ariaSnapshot({ timeout: 1000 })).split('\n');
      says = /^- '?([a-z]+(?: "(?:[^"\\]|\\.)*")?(?: \[[^\]]*\])*)/.exec(line)?.[1].slice(0, 160) ?? 'something without a role';
    } catch { /* nothing has it */ }
    return redact({ says, ...(await page.evaluate(readFocus)) });
  }

  /**
   * Presses one key `times` times and notes each stop. A stop that is covered, is out of sight, or looks the
   * same with and without the focus (`ring: false`) gets a picture. Of the last stop nobody knows the ring.
   */
  async function press(page, times, name, key = 'Tab') {
    const stops = [];
    const keep = (stop, shot) => {
      stop.picture = path.join(pictures, `${run}-${name}-${stop.n}.png`);
      fs.writeFileSync(stop.picture, shot);
    };
    let last;
    for (let n = 1; n <= times; n += 1) {
      await page.keyboard.press(key);
      await page.waitForTimeout(150);
      if (last?.look) {
        const left = await last.el.evaluate((el) => el !== document.activeElement).catch(() => false); // false: a new page
        if (left && await last.el.evaluate(readLook) === last.look) { last.stop.ring = false; keep(last.stop, last.shot); }
      }
      const stop = { n, ...(await focus(page)) };
      const shot = await page.screenshot();
      if (stop.covered || stop.inSight === false) keep(stop, shot);
      stops.push(stop);
      const el = await page.evaluateHandle(() => document.activeElement);
      last = { stop, shot, el, look: stop.box && await el.evaluate(readLook) };
    }
    return stops;
  }

  /**
   * axe on the page as it stands now, or on one part of it (a CSS selector), with the checker's tags and no
   * trial rules. One rule is ours: ACC-1 asks that a window has a name, and the tags leave that out.
   */
  async function scan(page, part) {
    if (!(await page.evaluate(() => Boolean(window.axe)))) await page.evaluate(fromHq('axe-core').source);
    return page.evaluate(async ({ part: where, tags }) => {
      const found = await window.axe.run(where ? { include: [[where]] } : document, {
        runOnly: { type: 'tag', values: tags }, rules: { 'aria-dialog-name': { enabled: true } }, resultTypes: ['violations', 'incomplete'],
      });
      const short = (list) => list.map((rule) => ({ rule: rule.id, says: rule.help, count: rule.nodes.length, places: rule.nodes.slice(0, 10).map((node) => node.target.join(' ')) }));
      return { faults: short(found.violations), toJudge: short(found.incomplete) };
    }, { part, tags: TAGS });
  }

  return { open, close, picture, measure, focus, press, scan };
};
module.exports.ratio = ratio;

/* ---- its own test ---- */

const HEAD = '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>test</title><body style="margin:0;background:#fff;font:16px Arial;color:#000">';
const PAGE = `${HEAD}<main><h1>Test</h1>
<p id="over">Words under a sheet</p>
<label>Password <input id="secret" type="password"></label>
<button id="hidden">Hidden</button> <button id="bare" style="outline:none">No ring</button> <a id="end" href="/account?token=made-up-token">Account</a></main>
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
  new WebSocket('ws://' + location.host + '/socket').onopen = (e) => { try { e.target.send('x'); } catch {} };
</script></body></html>`;

/** Each with what `measure` must say of it: a ratio, or the words of its `void`. */
const WORDS = {
  under: ['<p id="under" style="color:#777">Words just under the limit</p>', 4.47],
  enough: ['<p id="enough" style="color:#767676">Words just over the limit</p>', 4.54],
  pale: ['<p id="pale">Dark words, and <span style="color:#bbb">a pale end of them</span></p>', 1.92],
  icon: ['<p><a id="icon" href="#x" style="display:inline-block;background:#0a6b3d;color:#fff;padding:12px"><svg width="20" height="20"><rect width="20" height="20" fill="#fff"/></svg> Call us</a></p>', 6.59],
  button: ['<p><button id="button" style="border:0;background:#0a6b3d;color:#fff;padding:12px">Book now</button></p>', 6.59],
  short: ['<div style="background:#111;padding:10px"><div style="background:#fff;width:200px;padding:10px"><p id="short" style="color:#222;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">A long name of a thing that does not fit on its card at all</p></div></div>', 15.9],
  faded: ['<div style="opacity:.6;background:#969696;padding:10px"><p id="faded" style="color:#323232;margin:0">Words in a faded card</p></div>', 2.06],
  link: ['<div style="position:relative"><p id="link" style="color:#777">Words under a see-through link</p><a href="#x" aria-label="card" style="position:absolute;inset:0"></a></div>', 4.47],
  spoken: ['<p id="spoken" style="color:#777">More<span style="position:absolute;width:1px;height:1px;overflow:hidden;white-space:nowrap"> about this shop</span></p>', 4.47],
  hint: ['<p><input id="hint" aria-label="Email" placeholder="you@example.com" style="border:9px solid #999;padding:12px;background:#fff"><style>#hint::placeholder{color:#767676;opacity:1}</style></p>', 4.54, { hint: true }],
  half: ['<div style="position:relative"><p id="half">Words half under a bar that lets a click through</p><div style="position:absolute;inset:0 0 50% 0;background:#111;pointer-events:none"></div></div>', /is covered/],
  unseen: ['<p id="unseen" style="visibility:hidden">Words nobody sees</p>', /no words to be seen/],
  changing: ['<style>@keyframes go{from{color:#000}to{color:#bbb}}#changing{animation:go 3s linear infinite}</style><p id="changing">Words that change</p>', /still changing/],
  behind: ['<style>@keyframes by{from{background:#fff}to{background:#555}}#band{animation:by 1s linear infinite alternate}</style><div id="band"><p id="behind">Words on a ground that changes</p></div>', /behind the words moves/],
  painted: ['<p id="painted" style="background:linear-gradient(90deg,red,blue);-webkit-background-clip:text;background-clip:text;color:transparent">Painted words</p>', /are painted/],
  long: [`<p id="long" style="width:120px">${'Many words in a narrow column. '.repeat(60)}</p>`, /outside the window/],
};

async function selfTest(folder) {
  const assert = require('assert/strict');
  const seen = [];
  const server = require('http').createServer((req, res) => {
    seen.push(`${req.method} ${req.url}`);
    res.setHeader('content-type', 'text/html');
    if (req.url === '/words') {
      res.setHeader('content-security-policy', "script-src 'none'"); // some live pages are as strict
      res.end(`${HEAD}<main><h1>Words</h1>${Object.values(WORDS).map(([html]) => html).join('\n')}</main></body></html>`);
    } else res.end(PAGE);
  });
  server.on('upgrade', (req, socket) => { seen.push('a web socket'); socket.destroy(); });
  await new Promise((ready) => { server.listen(0, '127.0.0.1', ready); });
  const home = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const browser of ['chromium', 'webkit', 'firefox']) {
      const t = module.exports(folder, browser);
      const view = await t.open(browser);
      try {
        const { page } = view;
        await page.goto(`${home}/`);
        const over = await t.measure(page, page.locator('#over'), 'over');
        assert.match(over.void, /covered by div "A sheet"/);
        assert.equal(over.lowest, undefined, 'a void measure gives no number');
        await page.locator('#secret').evaluate((el) => el.focus()); // the test's own page; a walk never does this
        await page.keyboard.type('made-up-word-9');
        const typed = await t.focus(page);
        assert.equal(typed.says, 'textbox "Password"');
        assert.equal(typed.filled, true);
        const stops = [typed, ...await t.press(page, 2, 'job')];
        assert.deepEqual(stops.map((stop) => Boolean(stop.covered)), [false, true, false], `${browser}: the second stop lies under a sheet`);
        assert.ok(fs.existsSync(stops[1].picture), 'and has its picture');
        await page.locator('#hidden').evaluate((el) => el.focus());
        const [bare] = await t.press(page, 2, 'ring'); // the second is what shows that the first had no ring
        assert.equal(bare.says, 'button "No ring"');
        assert.equal(bare.ring, false, `${browser}: a stop without a ring is named`);
        assert.ok(fs.existsSync(bare.picture));
        await page.locator('#end').evaluate((el) => el.focus());
        const account = await t.focus(page);
        assert.match(account.says, /link "Account"/);
        assert.equal(/made-up/.test(JSON.stringify([...stops, account])), false, `${browser}: neither what was typed nor a token comes back`);
        assert.equal(await page.evaluate(() => window.sent), 403);
        assert.equal(view.guardLog.length > 0, true, 'the guard wrote down the write it refused');
        assert.equal(await page.evaluate(() => window.counted), 'stopped');

        await page.goto(`${home}/words`);
        for (const [id, [, expected, options]] of Object.entries(WORDS)) {
          const found = await t.measure(page, page.locator(`#${id}`), id, options);
          if (typeof expected === 'number') {
            assert.ok(Math.abs(found.lowest - expected) <= 0.03, `${browser}, ${id}: ${expected}, not ${JSON.stringify(found)}`);
            assert.equal(found.enough, expected >= 4.5, `${browser}, ${id}`);
          } else assert.match(String(found.void), expected, `${browser}, ${id}: ${JSON.stringify(found)}`);
          if (id === 'spoken') assert.deepEqual(found.leftOut, ['about this shop']);
        }
        const traces = await page.evaluate(() => document.querySelectorAll('[data-a11y-words],[data-a11y-part]').length + document.adoptedStyleSheets.length + CSS.highlights.size);
        assert.equal(traces, 0, `${browser}: the page is as it was`);

        await page.locator('h1').evaluate((el) => { el.insertAdjacentHTML('afterend', '<div id="opened"><img src="data:,"><div role="dialog">A window with no name</div></div>'); });
        assert.deepEqual((await t.scan(page, '#opened')).faults.map((f) => f.rule).sort(), ['aria-dialog-name', 'image-alt'], 'what was opened is scanned as it stands');
      } finally {
        await t.close(view);
      }
      const phone = await t.open(browser, { width: 390, height: 844, mobile: true });
      try {
        await phone.page.goto(`${home}/words`);
        assert.equal(await phone.page.evaluate(() => window.innerWidth), 390);
        assert.equal((await t.measure(phone.page, phone.page.locator('#under'), 'phone')).lowest, 4.47, `${browser}: the same on a phone`);
      } finally {
        await t.close(phone);
      }
      console.log(`${browser}: as it should be`);
    }
    assert.deepEqual(seen.filter((line) => !line.startsWith('GET')), [], 'no write and no web socket reached the server');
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
