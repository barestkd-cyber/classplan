/* ============================================================================
 * Zooming the schedule grid on a phone (owner, 2026-12-13)
 * ----------------------------------------------------------------------------
 * Plain Node, no dependencies. Run from the classplan repo root:
 *     node tests/grid-zoom.test.js
 *
 * A phone could not zoom out to see the whole week, because the page is
 * exactly as wide as the screen. Two fingers on the grid now size the grid
 * itself. This runs the real handlers against a fake page.
 * ========================================================================== */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); console.log('  ok   ' + name); passed++; }
  catch (e) { console.error('  FAIL ' + name + '\n       ' + (e && e.message)); failed++; process.exitCode = 1; }
}

const start = src.indexOf('let gridZoom = 1;');
const end = src.indexOf('}, { passive: true });', src.indexOf("document.addEventListener('touchend'", start)) + 22;
const block = src.slice(start, end);

// A page whose grid is 640 wide in a 375 wide phone.
function page(saved) {
  const listeners = {}, store = {};
  if (saved !== undefined) store['btkd-grid-zoom'] = saved;
  const grid = { style: { zoom: '' }, scrollWidth: 640 };
  const scroller = { clientWidth: 375 };
  const cell = { closest: sel => (sel === '.sched-scroll' ? scroller : null) };
  const ctx = vm.createContext({
    Math, Number, String,
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } },
    document: {
      addEventListener: (t, fn) => { listeners[t] = fn; },
      querySelector: () => scroller,
      getElementById: () => grid,
    },
  });
  vm.runInContext(block + '\nthis.api = { get zoom(){ return gridZoom; }, applyGridZoom, clampGridZoom, gridZoomRange };', ctx);
  const touches = pts => pts.map(p => ({ clientX: p[0], clientY: p[1] }));
  return {
    grid, store, api: ctx.api, cell,
    fire(type, pts, target) { listeners[type]({ touches: touches(pts), target: target || cell }); },
  };
}
const FIT = 375 / 640;

test('the smallest size is the whole week across the screen', () => {
  const p = page();
  const r = p.api.gridZoomRange();
  assert.ok(Math.abs(r.min - FIT) < 1e-9);
  assert.strictEqual(r.max, 1.5);
});

test('two fingers moving together shrink the grid, and it stops at the whole week', () => {
  const p = page();
  p.fire('touchstart', [[100, 400], [300, 400]]);
  p.fire('touchmove', [[120, 400], [280, 400]]);
  assert.ok(Math.abs(p.api.zoom - 0.8) < 1e-9);
  p.fire('touchmove', [[195, 400], [205, 400]]);
  assert.ok(Math.abs(p.api.zoom - FIT) < 1e-9);
  assert.ok(Math.abs(Number(p.grid.style.zoom) - FIT) < 1e-9);
});

test('two fingers moving apart grow it, up to half again its size', () => {
  const p = page();
  p.fire('touchstart', [[180, 400], [220, 400]]);
  p.fire('touchmove', [[0, 400], [400, 400]]);
  assert.strictEqual(p.api.zoom, 1.5);
});

test('the size is kept on the device when the fingers lift', () => {
  const p = page();
  p.fire('touchstart', [[100, 400], [300, 400]]);
  p.fire('touchmove', [[150, 400], [250, 400]]);
  p.fire('touchend', []);
  assert.strictEqual(p.store['btkd-grid-zoom'], '0.59');
});

test('a kept size comes back, and one that no longer fits is pulled in range', () => {
  assert.strictEqual(page('0.75').api.zoom, 0.75);
  const p = page('0.2');
  p.api.applyGridZoom();
  assert.ok(Math.abs(p.api.zoom - FIT) < 1e-9);
});

test('one finger scrolls and never changes the size', () => {
  const p = page();
  p.fire('touchstart', [[100, 400]]);
  p.fire('touchmove', [[10, 400]]);
  p.fire('touchend', []);
  assert.strictEqual(p.api.zoom, 1);
  assert.strictEqual(p.store['btkd-grid-zoom'], undefined);
});

test('two fingers somewhere else on the page are left alone', () => {
  const p = page();
  const elsewhere = { closest: () => null };
  p.fire('touchstart', [[100, 400], [300, 400]], elsewhere);
  p.fire('touchmove', [[150, 400], [250, 400]], elsewhere);
  assert.strictEqual(p.api.zoom, 1);
});

test('the grid tells the browser to leave two-finger gestures to the page', () => {
  assert.ok(src.includes('.sched-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch;touch-action:pan-x pan-y;}'));
  assert.ok(/grid\.appendChild\(dayWrap\);\r?\n  \}\r?\n  applyGridZoom\(\);/.test(src));
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
