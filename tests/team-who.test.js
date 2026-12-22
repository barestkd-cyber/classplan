// Who a sign-in is on the team (owner, 2026-12-22): Class Plan asks the
// function, ties the sign-in there, and asks "who is this" only when two
// team members share one sign-in. Node 24+: node tests/team-who.test.js
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const page = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const lift = (name) => {
  const at = page.indexOf('function ' + name + '(');
  assert.ok(at > 0, name + ' is in the page');
  const a = page.lastIndexOf('async', at);
  const start = (a >= 0 && at - a <= 6) ? a : at;
  let depth = 0, i = page.indexOf('{', at);
  for (; i < page.length; i++) { if (page[i] === '{') depth++; else if (page[i] === '}' && --depth === 0) break; }
  return page.slice(start, i + 1);
};

const ID_A = '11111111-1111-4111-8111-111111111111', ID_B = '22222222-2222-4222-8222-222222222222';

/* A small stand-in for the page: answers come from a queue, one a call. */
function world(answers, opts) {
  opts = opts || {};
  const els = {};
  const el = (id) => (els[id] = els[id] || { style: {}, innerHTML: '' });
  const store = {};
  const w = {
    String, JSON, Object, Promise,
    sent: [], reloads: 0, denied: 0, started: 0,
    TEAM_FN: 'https://example.invalid/fn',
    TV: { me: null, as: opts.as || '' },
    BTKD: { getSession: async () => ({ access_token: 't' }) },
    fetch: async (url, o) => { w.sent.push(JSON.parse(o.body)); const out = answers.shift(); return { ok: true, json: async () => out }; },
    document: { getElementById: el },
    sessionStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    location: { reload() { w.reloads++; } },
    cpWantsTeam: () => !!opts.wantsTeam,
    showCpDenied() { w.denied++; },
    tvStart() { w.started++; }, tvLoadExtras() {}, tvRender() {},
    els,
  };
  vm.createContext(w);
  vm.runInContext(['tvEsc', 'tvCall', 'tvWho', 'tvPickWho', 'cpTeamOrDenied'].map(lift).join('\n'), w);
  return w;
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('every call from Class Plan asks for the tie; a named person rides along', async () => {
  const w = world([{ team: false }, { team: false }], {});
  await w.tvCall({ action: 'me' });
  assert.deepEqual(w.sent[0], { action: 'me', link: true });
  w.TV.as = ID_A;
  await w.tvCall({ action: 'schedule' });
  assert.deepEqual(w.sent[1], { action: 'schedule', link: true, as: ID_A });
});

test('a sign-in just tied to an instructor loads again once, into the planner', async () => {
  const w = world([{ team: true, kind: 'instructor', first_name: 'Alex', linked: true }, { team: true, kind: 'instructor', first_name: 'Alex', linked: true }]);
  await w.cpTeamOrDenied();
  assert.equal(w.reloads, 1);
  assert.equal(w.started, 0);
  await w.cpTeamOrDenied();                       // even if the function said it again: no loop
  assert.equal(w.reloads, 1);
  assert.equal(w.started, 1);
});

test('a leader just tied stays on the team page; so does anybody already tied', async () => {
  const w = world([{ team: true, kind: 'leader', first_name: 'Sam', linked: true }]);
  await w.cpTeamOrDenied();
  assert.equal(w.reloads, 0);
  assert.equal(w.els['cp-team'].style.display, 'block');
  const w2 = world([{ team: true, kind: 'assistant', first_name: 'Alex', linked: false }]);
  await w2.cpTeamOrDenied();
  assert.equal(w2.reloads, 0);
  assert.equal(w2.started, 1);
});

test('two team members on one sign-in: it asks who, then carries the answer', async () => {
  const w = world([
    { team: true, choose: [{ id: ID_A, first_name: 'Alex' }, { id: ID_B, first_name: 'Sam' }] },
    { team: true, kind: 'assistant', first_name: 'Sam', linked: false },
  ]);
  await w.cpTeamOrDenied();
  const html = w.els['cp-team-body'].innerHTML;
  assert.ok(html.includes('Who is this?'));
  assert.ok(html.includes('data-who="' + ID_A + '"') && html.includes('>Alex</button>') && html.includes('>Sam</button>'));
  assert.equal(w.denied, 0);
  assert.equal(w.started, 0);
  w.tvPickWho(ID_B);
  await new Promise(r => setTimeout(r, 10));
  assert.equal(w.sent[1].as, ID_B);
  assert.equal(w.TV.me.first_name, 'Sam');
});

test('the curriculum button names its person in the link, so that visit is not asked', async () => {
  const w = world([{ team: true, kind: 'assistant', first_name: 'Sam', linked: false }], { as: ID_B });
  await w.cpTeamOrDenied();
  assert.equal(w.sent[0].as, ID_B);
  assert.ok(/const CP_WHO = \(new URLSearchParams\(location\.hash\.replace\(\/\^#\/, ''\)\)\.get\('who'\) \|\| ''\)\.trim\(\);/.test(page));
  assert.ok(page.includes("as: CP_WHO };"));
});

test('somebody not on the team is still turned away', async () => {
  const w = world([{ team: false }]);
  await w.cpTeamOrDenied();
  assert.equal(w.denied, 1);
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log('  ok   ' + name); }
    catch (e) { failed++; console.log('  FAIL ' + name + '\n' + (e && e.stack || e)); }
  }
  console.log(failed ? failed + ' failed' : 'all ' + tests.length + ' passed');
  process.exit(failed ? 1 : 0);
})();
