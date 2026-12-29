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
 * Try it after a change:  node accessibility-tools.cjs --self-test <an empty folder under _ops> [one browser]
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

/* ---- what may be given back ---- */

const oneLine = (words) => words.replace(/[\u200b\u00ad]/g, '').replace(/\s+/g, ' ').trim(); // as a name is made

/**
 * An address without anything that could be a code or a typed word. Only plain small words get through, so a step or a
 * name with a digit, a capital or a sign in it is `…`, and so is all that follows a word such as `reset`.
 */
const plainWords = /^[a-z]+(?:[-_][a-z]+)*(?:\.[a-z]{2,4})?$/;
const address = (href) => {
  const [, kind = '', host = '', rest] = /^([a-z][a-z\d+.-]*:)?(\/\/[^/?#]*)?([^]*)$/i.exec(href.trim());
  if (kind && !/^https?:$/i.test(kind)) return `${kind}\u2026`; // mailto:, tel:, data:
  const [place] = /^[^?#&;]*/.exec(rest);
  const more = rest.slice(place.length).split(/(?=[?#&;])/).filter(Boolean);
  let secret = false;
  const steps = place.split('/').map((step) => {
    const said = !step || (!secret && plainWords.test(step)) ? step : '\u2026';
    secret ||= /^(?:reset|invite|verify|confirm|unsubscribe|token|claim|magic|activate|join|code)/i.test(step);
    return said;
  });
  return kind + host.replace(/^\/\/.*@/, '//') + steps.join('/') + more.map((part) => {
    const name = part.slice(1).split('=')[0];
    const value = part.includes('=');
    if (part.length === 1) return part; // a link to `#` goes nowhere, and that is worth reading
    return part[0] + (plainWords.test(name) && (value || (part[0] === '#' && !secret)) ? name : '\u2026') + (value ? '=\u2026' : '');
  }).join('');
};

/** Cuts all that stands in a box out of some words. Longest first, so no end of it stays. */
const cutter = (typed) => {
  const pieces = [...new Set(typed.map(oneLine))].filter(Boolean).sort((a, b) => b.length - a.length);
  return (words) => pieces.reduce((left, piece) => left.replace(new RegExp(piece.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '\ue000'), oneLine(words))
    .replace(/\bhttps?:\/\/\S+/gi, address).replace(/(?<![\w@/.-])(?:[\w-]+\.)+[a-z]{2,}\/\S+/gi, (bare) => address(`//${bare}`).slice(2)).replace(/\ue000/g, '[typed]');
};

/* ---- these run in the page ---- */

/** All that stands in a box, or in a part that can be written in. No answer of these tools repeats it. */
const readTyped = () => {
  const typed = [];
  const noWords = ['button', 'submit', 'reset', 'image', 'checkbox', 'radio', 'range', 'color', 'hidden'];
  const look = (root) => {
    for (const n of root.querySelectorAll('*')) {
      if (n.shadowRoot) look(n.shadowRoot);
      if (n.matches('textarea, input')) { if (!noWords.includes(n.type)) typed.push(n.value); }
      if (n.matches('textarea') || n.isContentEditable) typed.push(...[...n.childNodes].filter((c) => c.nodeType === 3).map((c) => c.data));
      if (n.isContentEditable) typed.push(n.innerText);
    }
  };
  look(document);
  return typed.flatMap((words) => [words, ...words.split('\n')]);
};

/**
 * The words that somebody can see in `el`, one part for each piece of text: its color, size and lines, each
 * line cut to what the page shows of it. `unread` names what has words that cannot be read this way.
 * `hint`: the hint in a box instead.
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
          const dots = (style.textOverflow === 'ellipsis' && right > box.right) || (!['none', undefined].includes(style.webkitLineClamp) && n.scrollHeight > n.clientHeight + 1);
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
  const unread = new Set();
  const big = (x) => x.width > 2 && x.height > 4;
  const opacity = (from) => [...up(from)].reduce((all, n) => all * parseFloat(getComputedStyle(n).opacity), 1);
  /** The size on the screen: a part drawn smaller than its CSS says has smaller words. */
  const sizeOf = (from, style) => {
    let n = from;
    while (n.parentElement && !(n.offsetHeight > 0)) n = n.parentElement;
    const drawn = n.getBoundingClientRect().height / n.offsetHeight;
    return parseFloat(style.fontSize) * (drawn < 0.9 ? drawn : 1); // over 0.9 it may be only the rounding
  };
  const add = (from, words, lines, style, more) => {
    const boxes = lines.filter(big);
    const seen = opacity(from);
    if (!boxes.length || !seen || style.visibility !== 'visible') { leftOut.push(words); return; }
    parts.push({
      from, words, boxes, seen, color: fillOf(style), size: sizeOf(from, style), weight: Number(style.fontWeight),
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
      const free = box.width - left - right - width;
      const atEnd = own.textAlign === 'right' || own.textAlign === (own.direction === 'rtl' ? 'start' : 'end');
      const x = box.left + left + (own.textAlign === 'center' ? free / 2 : atEnd ? free : 0);
      add(el, el.placeholder, [cut({ left: x, top: box.top + top, right: x + width, bottom: box.top + top + height }, el)], style,
        { byBackground: true, color: `rgba(${r}, ${g}, ${b}, ${(a / 255) * parseFloat(style.opacity)})` });
    }
  } else {
    const shown = (n) => {
      const style = getComputedStyle(n);
      if (style.visibility !== 'visible' || !opacity(n)) return false;
      return style.display === 'contents' || big(cut(n.getBoundingClientRect(), n));
    };
    const noWords = ['checkbox', 'radio', 'range', 'color', 'hidden', 'image'];
    const always = ['file', 'submit', 'reset', 'date', 'time', 'month', 'week', 'datetime-local']; // these show words of the browser
    for (const n of [el, ...el.querySelectorAll('*')]) {
      const tag = n.tagName.toLowerCase();
      const box = n.matches('select, iframe, object, embed') || (n.matches('textarea') && (n.value || n.placeholder))
        || (n.matches('input') && !noWords.includes(n.type) && (n.value || n.placeholder || always.includes(n.type)))
        || n.matches('canvas') || (n.matches('img') && n.alt && n.complete && !n.naturalWidth);
      if (box && shown(n)) unread.add(`<${tag}>`);
      if (!(n instanceof HTMLElement)) continue;
      const style = getComputedStyle(n);
      for (const which of ['::before', '::after']) {
        const made = getComputedStyle(n, which);
        const words = made.content.replace(/url\((?:"[^"]*"|[^)]*)\)/g, '').replace(/\/\s*"(?:[^"\\]|\\.)*"\s*$/, ''); // no picture, and not what is only said
        const some = (words.match(/"(?:[^"\\]|\\.)*"/g) || []).some((x) => /[\p{L}\p{N}\p{Sc}]/u.test(x)) || /\b(counters?|attr)\(/.test(words);
        if (some && made.display !== 'none' && made.visibility === 'visible' && parseFloat(made.opacity) && (shown(n) || (made.position === 'absolute' && opacity(n) && !n.offsetWidth))) unread.add(`<${tag}>${which}`);
      }
      for (const which of ['::first-line', '::first-letter', ...(style.display === 'list-item' ? ['::marker'] : [])]) {
        const own = fillOf(getComputedStyle(n, which));
        if (own && own !== fillOf(style) && n.innerText?.trim() && shown(n)) unread.add(`<${tag}>${which}`);
      }
    }
    const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const node = texts.currentNode;
      const from = node.parentElement;
      if (!node.data.trim() || getComputedStyle(from).display === 'none' || from.closest('select, textarea, datalist')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const style = getComputedStyle(from);
      if (!(from instanceof HTMLElement)) { // a drawing or a formula: its words take their color another way
        const drawn = from.closest('text, math') && [...range.getClientRects()].some((line) => big(cut(line, from))) && shown(from);
        if (drawn) unread.add(`<${from.closest('svg, math').tagName.toLowerCase()}>`); else leftOut.push(node.data.trim());
        continue;
      }
      // WebKit paints nothing behind words that stand straight in a button, or that cannot be selected.
      const byBackground = from.matches('button') || (style.webkitUserSelect || style.userSelect) === 'none';
      add(from, node.data.trim(), [...range.getClientRects()].map((line) => cut(line, from)), style, { byBackground, node });
    }
  }
  window[Symbol.for('a11y-parts')] = parts;
  const lies = new Map();
  for (const { boxes } of parts) {
    for (const box of boxes) {
      for (const at of [0.1, 0.5, 0.9]) {
        const top = document.elementFromPoint(box.x + box.width * at, box.y + box.height / 2);
        if (top && !el.contains(top) && !top.contains(el)) lies.set(top, [top.tagName.toLowerCase(), top.innerText || '']);
      }
    }
  }
  return {
    parts: parts.map(({ from, node, picture, ...rest }) => rest), leftOut, unread: [...unread], lies: [...lies.values()], away: !el.isConnected,
    bar: [el, ...el.querySelectorAll('*')].some((n) => n.shadowRoot) ? 'a part of it is closed off (a shadow root)'
      : [...CSS.highlights].some(([name, marks]) => !name.startsWith('a11y-') && [...marks].some((mark) => el.contains(mark.startContainer) || el.contains(mark.endContainer))) ? 'the page has marked some of them itself'
        : '',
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
  const parts = window[Symbol.for('a11y-parts')];
  const all = '[data-a11y-words][data-a11y-words]';
  const each = [all, `${all} *`].flatMap((one) => [one, `${one}::before`, `${one}::after`]).join();
  const lay = async (rules) => { // a page's own rules may forbid a <style>
    const others = document.adoptedStyleSheets.filter((sheet) => sheet !== window[key]);
    window[key] = new CSSStyleSheet();
    window[key].replaceSync(rules.join('\n'));
    document.adoptedStyleSheets = rules.length ? [...others, window[key]] : others;
    await new Promise((drawn) => { requestAnimationFrame(() => requestAnimationFrame(drawn)); }); // WebKit pictures the frame before
  };
  parts.forEach((part, n) => { CSS.highlights.delete(`a11y-${n}`); part.from.removeAttribute('data-a11y-part'); });
  if (!how) {
    await lay([`${each},${all}::placeholder,${all} *::placeholder{transition:none!important}`]); // first the colors, at once: words with a transition of their own would fade back in
    await lay([]);
    el.removeAttribute('data-a11y-words');
    return true;
  }
  el.setAttribute('data-a11y-words', '');
  const rules = [`${each},${all}::placeholder{color:transparent!important;-webkit-text-fill-color:transparent!important;text-decoration-color:transparent!important;text-shadow:none!important;transition:none!important}`];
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
  await lay(rules);
  return parts.every(({ from, node }) => !node || getComputedStyle(from).webkitTextFillColor === 'rgba(0, 0, 0, 0)');
};

/** The box of what has the focus, and whether something else lies over its middle. */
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
    tag: el.tagName.toLowerCase(),
    text: isBox ? '' : el.innerText || '',
    filled: isBox ? Boolean(el.isContentEditable ? el.innerText.trim() : el.value) : undefined,
    href: el.getAttribute('href') || undefined,
    box: [box.x, box.y, box.width, box.height].map(Math.round),
    inSight,
    covered: covered && [top.tagName.toLowerCase(), top.innerText || ''],
  };
};

/** Where a thing is, and all that a ring could be drawn with, on itself and on the two boxes around it. */
const readLook = (el) => {
  const look = (n, pseudo) => {
    const style = getComputedStyle(n, pseudo);
    return [style.outlineStyle === 'none' ? '' : `${style.outlineWidth} ${style.outlineColor}`, style.boxShadow, style.borderColor,
      style.borderWidth, style.backgroundColor, style.color, style.textDecorationLine, style.opacity, style.transform];
  };
  const around = [el, el.parentElement, el.parentElement?.parentElement].filter(Boolean);
  const { x, y, width, height } = el.getBoundingClientRect();
  return { style: JSON.stringify([around.map((n) => look(n)), look(el, '::before'), look(el, '::after')]), box: [x, y, width, height].map(Math.round) };
};

/* ---- pictures ---- */

const pixel = (png, spot) => [...png.data.subarray(spot, spot + 3)];
const same = (one, other) => one.every((c, k) => Math.abs(c - other[k]) <= 3);
const step = (one, other) => one.some((c, k) => Math.abs(c - other[k]) > 24);

/**
 * Whether a thing and the edge around it look the same in two pictures, one with the focus and one after it went
 * to `next`. Nothing under and around `next` counts: its own ring is there. No answer when nothing is left.
 */
const looksSame = (had, has, next, windowWidth) => {
  const scale = had.png.width / windowWidth;
  const edge = 5;
  let compared = 0;
  for (let y = -edge * scale; y < (had.box[3] + edge) * scale; y += 1) {
    for (let x = -edge * scale; x < (had.box[2] + edge) * scale; x += 1) {
      const [one, other] = [had, has].map(({ png, box }) => ({ png, x: Math.round(box[0] * scale + x), y: Math.round(box[1] * scale + y) }));
      if ([one, other].some((at) => at.x < 0 || at.y < 0 || at.x >= at.png.width || at.y >= at.png.height)) continue;
      const [atX, atY] = [other.x / scale, other.y / scale];
      if (next && atX > next[0] - 7 && atX < next[0] + next[2] + 7 && atY > next[1] - 7 && atY < next[1] + next[3] + 7) continue;
      if (!same(...[one, other].map((at) => pixel(at.png, (at.y * at.png.width + at.x) * 4)))) return false;
      compared += 1;
    }
  }
  return compared ? true : undefined;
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
   * way, or judge from the picture. `leftOut` names words that nobody sees (a screen reader may say them),
   * `notRead` what else in it has words. With something not read it says "not enough", never "enough".
   */
  async function measure(page, locator, name, { hint = false } = {}) {
    if (!(await locator.count())) return { name, void: 'not on the page' };
    const el = await locator.first().elementHandle(); // the same one to the end, also when the page puts another in its place
    await el.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(700);
    const out = { name };
    const none = (why) => redact({ ...out, void: why });
    const isAway = () => el.evaluate((n) => !n.isConnected).catch(() => true);
    try {
      return await measureWords(page, el, out, none, hint);
    } catch (err) {
      if (await isAway()) return none('it went away while it was measured');
      throw err;
    } finally {
      await el.dispose();
    }
  }

  async function measureWords(page, el, out, none, hint) {
    const still = (read) => JSON.stringify(read.parts.map((part) => [part.color, part.seen, part.boxes]));
    const cut = cutter(await page.evaluate(readTyped));
    const before = await el.evaluate(readWords, hint);
    await page.waitForTimeout(400);
    const now = await el.evaluate(readWords, hint);
    if (now.away) return none('it went away while it was measured');
    for (const part of now.parts) part.words = cut(part.words);
    Object.assign(out, { words: now.parts.map((part) => part.words).join(' ').slice(0, 300), picture: await picture(page, out.name) });
    if (now.leftOut.length) out.leftOut = now.leftOut.slice(0, 5).map((words) => cut(words).slice(0, 40));
    if (now.unread.length) out.notRead = now.unread.slice(0, 5);
    if (now.bar) return none(`not all of its words can be measured: ${now.bar}`); // nor could a closed part be left as it was
    if (!now.parts.length && now.unread.length) return none('its words cannot be measured: judge from the picture');
    if (!now.parts.length) return none(hint ? 'no hint to be seen: the box has none, or is filled' : 'no words to be seen in it');
    if (now.parts.some((part) => part.painted)) return none('the words are painted with a picture or a run of colors: judge from the picture');
    if (now.outside) return none('part of the words lies outside the window: measure a smaller piece');
    if (still(before) !== still(now)) return none('it was still moving, or its color was still changing');

    const shots = [];
    let gone = true;
    try {
      for (const [how, wait] of [['ground', 0], ['ink', 0], ['ground', 70], ['probe', 0], ['ground', 170]]) { // uneven, so that a pulse is not met at the same beat
        gone = (await el.evaluate(paint, how)) && gone;
        await page.waitForTimeout(wait);
        shots.push(PNG.sync.read(await page.screenshot()));
      }
    } finally {
      await el.evaluate(paint, null).catch(() => {}); // a page that has gone took it all with it
    }
    if ((await el.evaluate(readWords, hint)).away) return none('it went away while it was measured');
    if (!gone) return none('its words could not be taken out of the picture: judge from the picture');
    const [ground, ink, again, probe, last] = shots;
    const scale = ground.width / now.windowWidth;
    const lies = [...new Set(now.lies.map(([tag, words]) => `${tag} "${cut(words).slice(0, 30)}"`))];
    let worst;
    for (const part of now.parts) {
      const need = part.size >= 24 || (part.size >= 18.66 && part.weight >= 700) ? 3 : 4.5;
      const which = `"${part.words.slice(0, 30)}"`;
      let pixels = 0;
      let unseen = 0;
      let edges = 0;
      for (const box of part.boxes) { // a pixel in from each side, and only as high as letters are
        for (let y = Math.ceil((box.y + box.height * 0.15) * scale); y < Math.min(ground.height, (box.y + box.height * 0.85) * scale - 1); y += 1) {
          for (let x = Math.max(0, Math.ceil(box.x * scale) + 1); x < Math.min(ground.width, (box.x + box.width) * scale - 1); x += 1) {
            const spot = (y * ground.width + x) * 4;
            const behind = pixel(ground, spot);
            if (!same(behind, pixel(again, spot)) || !same(behind, pixel(last, spot))) return none('what lies behind the words moves: judge from the picture');
            pixels += 1;
            const painted = pixel(probe, spot);
            if (same(behind, painted)) { unseen += 1; continue; }
            const beside = [x > 0 && spot - 4, x < ground.width - 1 && spot + 4, y > 0 && spot - ground.width * 4, y < ground.height - 1 && spot + ground.width * 4];
            if (beside.some((at) => at !== false && step(painted, pixel(probe, at)))) { edges += 1; continue; } // half covered: a mix of two colors
            const drawn = pixel(ink, spot);
            const found = ratio(drawn, behind);
            if (!worst || found / need < worst.lowest / worst.need) worst = { lowest: found, need, size: `${Math.round(part.size * 100) / 100}px ${part.weight}`, color: drawn, ground: behind, part: part.words };
          }
        }
      }
      if (!pixels) return none(`${which} is too small to measure: judge from the picture`);
      if (unseen > pixels / 100 || edges > pixels / 2) return none(`${which} is covered${lies.length ? ` by ${lies.join(', ')}` : ', or too see-through to be seen, or cannot be measured'}`);
    }
    const lowest = Math.floor(worst.lowest * 100) / 100;
    const enough = worst.lowest >= worst.need;
    if (enough && now.unread.length) return none(`not all of its words can be measured, see notRead; the others have ${lowest}, and need ${worst.need}`);
    if (now.parts.length === 1) delete worst.part; else worst.part = worst.part.slice(0, 40);
    return redact({ ...out, ...worst, lowest, enough });
  }

  /** What has the focus: role, name, address, box, whether it can be seen. Nothing that was typed, no value in an address. */
  async function focus(page) {
    const cut = cutter(await page.evaluate(readTyped));
    const { tag, text, href, covered, ...rest } = (await page.evaluate(readFocus)) ?? {};
    let says = tag ? `${tag}: what has the focus inside it cannot be read from here` : 'nothing has the focus';
    if (tag && tag !== 'iframe') {
      try {
        const [line] = (await page.locator(':focus').ariaSnapshot({ timeout: 1000 })).split('\n');
        const plain = line.startsWith("- '") ? line.slice(3).replace(/''/g, "'") : line.slice(2);
        const [, role, named, more] = /^([a-z]+)(?: ("(?:[^"\\]|\\.)*"))?((?: \[[^\]]*\])*)/.exec(plain) ?? [];
        says = role ? `${role}${named ? ` "${cut(JSON.parse(named)).slice(0, 120)}"` : ''}${more}` : 'something without a role';
      } catch { /* it stands in a part of its own (a shadow root) */ }
    }
    if (!tag) return { says };
    return redact({
      says, text: cut(text).slice(0, 60) || undefined, href: href && cut(address(href)), ...rest,
      covered: covered && `${covered[0]} "${cut(covered[1]).slice(0, 30)}"`,
    });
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
    const windowWidth = await page.evaluate(() => innerWidth);
    let last;
    for (let n = 1; n <= times; n += 1) {
      await page.keyboard.press(key);
      await page.waitForTimeout(150);
      let stop;
      for (let k = 0; !stop; k += 1) {
        try { stop = { n, ...(await focus(page)) }; } catch (err) { if (k > 2 || !/context was destroyed|navigation/i.test(err.message)) throw err; await page.waitForLoadState(); }
      }
      const shot = await page.screenshot();
      const png = PNG.sync.read(shot);
      if (last?.look) {
        const left = await last.el.evaluate((el) => el !== document.activeElement).catch(() => false); // false: a new page
        const look = left && await last.el.evaluate(readLook);
        if (left && (look.style === last.look.style || looksSame({ png: last.png, box: last.look.box }, { png, box: look.box }, stop.box, windowWidth))) {
          last.stop.ring = false;
          keep(last.stop, last.shot);
        }
      }
      if (stop.covered || stop.inSight === false) keep(stop, shot);
      stops.push(stop);
      const el = await page.evaluateHandle(() => document.activeElement);
      last = { stop, shot, png, el, look: stop.box && await el.evaluate(readLook) };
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
      const ran = await window.axe.run(where ? { include: [[where]] } : document, {
        runOnly: { type: 'tag', values: tags }, rules: { 'aria-dialog-name': { enabled: true } }, resultTypes: ['violations', 'incomplete'],
        ancestry: true, // a place by where it stands: the checker's own names repeat addresses, ids and what stands in a box
      });
      const list = (rules) => rules.map((rule) => ({ rule: rule.id, says: rule.help, count: rule.nodes.length, places: rule.nodes.slice(0, 10).map((node) => node.ancestry.join(' ')) }));
      return { faults: list(ran.violations), toJudge: list(ran.incomplete) };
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
<button id="hidden">Hidden</button> <button id="bare" style="outline:none">No ring</button> <style>#clear:focus{outline:2px solid #fff}</style><button id="clear">White ring</button> <button id="ringed">A ring</button> <button id="last">Last</button>
<a id="end" href="/account?token=made-up-token">Account</a> <a id="nested" href="/a?next=%2Fb%3Ftoken%3Dmade-up-token">Next</a> <a id="path" href="/invite/made-up-token">Join</a>
<div id="row" role="row" tabindex="-1">Key <input type="password" aria-label="Key" value="made-up &quot;key&quot;: it's"></div>
<div id="window" role="dialog" aria-label="Write" tabindex="-1"><div contenteditable="true"><h2>made-up heading</h2>made-up words</div></div>
<div style="position:relative;height:40px"><button id="under-typed" style="position:absolute;inset:0">Under</button><div contenteditable="true" style="position:absolute;inset:0">made-up cover</div></div>
<div id="host"></div></main>
<div id="sheet" style="position:absolute;background:#eee">A sheet</div>
<script>
  for (const id of ['over', 'hidden']) {
    const b = document.getElementById(id).getBoundingClientRect();
    const s = document.getElementById('sheet').cloneNode(true); s.removeAttribute('id');
    Object.assign(s.style, { left: b.x + 'px', top: b.y + 'px', width: b.width + 'px', height: b.height + 'px' });
    document.body.append(s);
  }
  document.getElementById('sheet').remove();
  document.getElementById('host').attachShadow({ mode: 'open' }).innerHTML = '<input aria-label="Inside">';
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
  smaller: ['<div style="transform:scale(.5);transform-origin:0 0"><p id="smaller" style="color:#888;font-size:26px;margin:0">Big words drawn small</p></div>', 3.54],
  fading: ['<div style="position:relative"><p id="fading" style="color:#222;margin:0">Words that fade out at the foot<br>of what can be seen<br>of a longer text</p><i style="position:absolute;inset:auto 0 0;height:48px;background:linear-gradient(transparent,#fff)"></i></div>', (found) => found.lowest < 2],
  masked: ['<p id="masked" style="color:#222;width:200px;white-space:nowrap;-webkit-mask-image:linear-gradient(90deg,#000 80%,transparent);mask-image:linear-gradient(90deg,#000 80%,transparent)">Words that fade out at their end</p>', /too see-through/],
  clamped: ['<p id="clamped" style="color:#222">$ 12 <span style="color:#bbb;width:28px;overflow:hidden;display:-webkit-inline-box;-webkit-box-orient:vertical;-webkit-line-clamp:2">Tea</span></p>', (found) => found.lowest < 2 || /cannot be measured/.test(found.void)], // the second in WebKit
  canvas: ['<p id="canvas">A drawing <canvas width="20" height="20"></canvas></p>', /not all of its words/],
  broken: ['<p id="broken">A photo <img src="data:," alt="Two cakes"></p>', /not all of its words/],
  price: ['<style>#price::before{content:"$";color:#ccc}</style><p id="price">12</p>', /not all of its words/],
  struck: ['<p id="struck" style="color:#777"><span style="text-decoration:line-through #777">Old price</span></p>', 4.47],
  dot: ['<div style="position:relative"><p id="dot" style="color:#777">Words with a round dot on them</p><i style="position:absolute;left:40.5px;top:7.3px;width:3px;height:3px;border-radius:50%;background:#111"></i></div>', 4.47],
  menu: ['<ul id="menu" style="padding:0;list-style:none"><li><a href="#x" style="color:#222;transition:color .8s">A menu</a></li></ul>', 15.9],
  strict: ['<p id="strict"><span style="-webkit-text-fill-color:#777!important">Words with a strict color</span></p>', /could not be taken out/],
  form: ['<label id="form">Email <input placeholder="you@example.com" style="background:#fff"></label><style>#form input::placeholder{color:#ccc;opacity:1}</style>', /not all of its words.* 21,/],
  filled: ['<p id="filled">Email <input value="made-up value" style="color:#ccc;background:#fff"></p>', /not all of its words/],
  choice: ['<p id="choice">Size <select style="color:#ccc;background:#fff"><option>Small</option></select></p>', /not all of its words/],
  after: ['<style>#after::after{content:" Sold out";color:#ccc}</style><p id="after">A cup</p>', /not all of its words/],
  drawing: ['<p id="drawing">A chart <svg width="90" height="20"><title>Chart</title><text x="0" y="15" fill="#bbb">Pale</text></svg></p>', /not all of its words/],
  apart: ['<div id="apart">Words <div><template shadowrootmode="open"><b style="color:#bbb">Pale</b></template></div></div>', /not all of its words/],
  bad: ['<p id="bad"><span style="color:#bbb">Pale</span> <input value="made-up value"></p>', 1.92],
  wordless: ['<style>#wordless::before{content:"\\2022"}#wordless::after{content:url("data:image/gif;base64,R0lGODlhAQABAAAAACw=")}</style><p id="wordless" style="color:#777"><input type="checkbox"> Yes <input aria-label="Name" style="width:20px"></p>', 4.47],
  marked: ['<p id="marked">Words that the page has marked</p><style>::highlight(own){background:#c00}</style>', /has marked some/],
  long: [`<p id="long" style="width:120px">${'Many words in a narrow column. '.repeat(60)}</p>`, /outside the window/],
};

async function selfTest(folder, browsers) {
  const assert = require('assert/strict');
  const seen = [];
  const server = require('http').createServer((req, res) => {
    seen.push(`${req.method} ${req.url}`);
    res.setHeader('content-type', 'text/html');
    if (req.url === '/slow') setTimeout(() => res.end(`${HEAD}<main><a href="/slow">Next page</a></main></body></html>`), 90 + (seen.length % 5) * 35); // while the tool reads the old page
    else if (req.url === '/words') {
      res.setHeader('content-security-policy', "script-src 'none'"); // some live pages are as strict
      res.end(`${HEAD}<main><h1>Words</h1>${Object.values(WORDS).map(([html]) => html).join('\n')}</main></body></html>`);
    } else res.end(PAGE);
  });
  server.on('upgrade', (req, socket) => { seen.push('a web socket'); socket.destroy(); });
  await new Promise((ready) => { server.listen(0, '127.0.0.1', ready); });
  const home = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const browser of browsers) {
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
        const rings = await t.press(page, 4, 'ring'); // the last is only there to show what the third looks like without the focus
        assert.deepEqual(rings.map((stop) => stop.says), ['button "No ring"', 'button "White ring"', 'button "A ring"', 'button "Last"']);
        assert.deepEqual(rings.map((stop) => stop.ring), [false, false, undefined, undefined], `${browser}: a stop with no ring to be seen is named, one with a ring is not`);
        assert.ok(fs.existsSync(rings[0].picture));
        const given = {};
        for (const id of ['end', 'nested', 'path', 'row', 'window', 'under-typed', 'host']) {
          await page.locator(`#${id}`).evaluate((el) => (el.shadowRoot?.querySelector('input') ?? el).focus());
          given[id] = await t.focus(page);
        }
        assert.match(given.end.says, /link "Account"/);
        assert.deepEqual([given.end.href, given.nested.href], ['/account?token=[redacted]', '/a?next=\u2026'], 'the names stay');
        assert.deepEqual(['/auth/sign-out', '/s/Ab12', '/code/abc', '/search/a%20cup/2', '/go/%2Fb%3Ftoken%3Dx?d=100%', '/a?Ab12', '/a?t=1&b2=3', '?page=2', '#', '/verify/ab#cd', '#main', '#Ab1', 'https://a:b@shop.test/x9/menu', 'tel:+15550100'].map(address),
          ['/auth/sign-out', '/s/\u2026', '/code/\u2026', '/search/\u2026/\u2026', '/go/\u2026?d=\u2026', '/a?\u2026', '/a?t=\u2026&\u2026=\u2026', '?page=\u2026', '#', '/verify/\u2026#\u2026', '#main', '#\u2026', 'https://shop.test/\u2026/menu', 'tel:\u2026'], 'only plain words of an address get through');
        assert.equal(cutter(['Two cups'])('See shop.test/invite/ab and TWO CUPS, a@b.test/c'), 'See shop.test/invite/\u2026 and [typed], a@b.test/c');
        assert.match(given.row.says, /^row "Key .*\[typed\]/);
        assert.match(given['under-typed'].covered, /^div "\[typed\]"/);
        assert.match(given.host.says, /^div: .*cannot be read/);
        assert.equal(/made-up/.test(JSON.stringify([...stops, ...rings, given])), false, `${browser}: neither what was typed nor a token comes back: ${JSON.stringify(given)}`);
        assert.equal(await page.evaluate(() => window.sent), 403);
        assert.equal(view.guardLog.length > 0, true, 'the guard wrote down the write it refused');
        assert.equal(await page.evaluate(() => window.counted), 'stopped');

        await page.goto(`${home}/words`);
        await page.locator('#marked').evaluate((el) => { const range = document.createRange(); range.selectNodeContents(el); CSS.highlights.set('own', new Highlight(range)); });
        for (const [id, [, expected, options]] of Object.entries(WORDS)) {
          const found = await t.measure(page, page.locator(`#${id}`), id, options);
          if (typeof expected === 'function') {
            assert.ok(expected(found), `${browser}, ${id}: ${JSON.stringify(found)}`);
            assert.notEqual(found.enough, true, `${browser}, ${id}`);
          } else if (typeof expected === 'number') {
            assert.ok(Math.abs(found.lowest - expected) <= 0.03, `${browser}, ${id}: ${expected}, not ${JSON.stringify(found)}`);
            assert.equal(found.enough, expected >= 4.5, `${browser}, ${id}`);
          } else {
            assert.match(String(found.void), expected, `${browser}, ${id}: ${JSON.stringify(found)}`);
            assert.equal(found.enough, undefined, `${browser}, ${id}`);
          }
          assert.equal(/made-up/.test(JSON.stringify(found)), false, `${browser}, ${id}: what stands in a box does not come back`);
          if (id === 'menu') assert.equal(await page.locator('#menu a').evaluate((el) => getComputedStyle(el).color), 'rgb(34, 34, 34)', `${browser}: the words are back at once`);
          if (id === 'spoken') assert.deepEqual(found.leftOut, ['about this shop']);
        }
        const traces = await page.evaluate(() => document.querySelectorAll('[data-a11y-words],[data-a11y-part]').length + document.adoptedStyleSheets.length + CSS.highlights.size);
        assert.equal(traces, 1, `${browser}: the page is as it was, with its own mark`);
        await page.locator('h1').evaluate((el) => { setTimeout(() => el.replaceWith(el.cloneNode(true)), 1500); });
        assert.match((await t.measure(page, page.locator('h1'), 'away')).void, /went away/, `${browser}: something that goes away gives no number`);
        await page.evaluate(() => { setTimeout(() => location.reload(), 1300); });
        assert.match((await t.measure(page, page.locator('h1'), 'reload')).void, /went away/, `${browser}: nor does a page that loads again`);
        await page.waitForLoadState();

        await page.locator('h1').evaluate((el) => { el.insertAdjacentHTML('afterend', '<div id="opened"><img src="data:,"><div role="dialog">A window with no name</div><input value="made-up value"><a id="made-up-id" href="/v?code=made-up"></a></div>'); });
        const { faults } = await t.scan(page, '#opened');
        assert.deepEqual(faults.map((f) => f.rule).sort(), ['aria-dialog-name', 'image-alt', 'label', 'link-name'], 'what was opened is scanned as it stands');
        for (const { places } of faults) assert.equal(await page.locator(places[0]).count(), 1, `${browser}: a place leads to one thing: ${places[0]}`);
        assert.equal(/made-up/.test(JSON.stringify(faults)), false, JSON.stringify(faults));
        for (let k = 0; k < 8; k += 1) {
          await page.goto(`${home}/slow`);
          await page.locator('a').evaluate((el) => el.focus());
          assert.equal((await t.press(page, 1, 'enter', 'Enter')).length, 1, `${browser}: a press that loads a page still gives its stop`);
        }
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
    console.error('node accessibility-tools.cjs --self-test <an empty folder under _ops> [one browser]');
    process.exit(2);
  }
  selfTest(path.resolve(process.argv[at + 1]), process.argv[at + 2] ? [process.argv[at + 2]] : ['chromium', 'webkit', 'firefox']).then(() => console.log('PASS'), (err) => { console.error(err); process.exitCode = 1; });
}
