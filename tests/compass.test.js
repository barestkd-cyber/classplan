// Compass, Progress and the class averages read the one shared set: ranks
// and stripes from the shared belt list, earned stripes from student_stripes,
// classes from attendance (owner, 2026-12-13). Node 24+: node tests/compass.test.js
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const page = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const lift = (name) => {
  const at = page.indexOf('function ' + name + '(');
  assert.ok(at > 0, name + ' is in the page');
  let depth = 0, i = page.indexOf('{', at);
  for (; i < page.length; i++) { if (page[i] === '{') depth++; else if (page[i] === '}' && --depth === 0) break; }
  return page.slice(at, i + 1);
};
const liftConst = (name) => {
  const at = page.indexOf('const ' + name + ' = ');
  assert.ok(at > 0, name + ' is in the page');
  return page.slice(at, page.indexOf(';', at) + 1);
};

// A small stand-in for the shared belt list, in its real shape.
const stripe = (cat, label, color) => ({ id: cat, cat, label, color });
const BELTS = [
  { group: 'Beginner', name: 'White Belt', stripes: { black: [stripe('stances', 'Stripe 1 — Stances & Commands', '#1c1c1c')], colored: [stripe('kicks', 'Blue Stripe — Kicks', '#2a6fdb')] } },
  { group: 'Beginner', name: 'Senior Orange Belt', stripes: { black: [stripe('stances', 'Stripe 1 — Stances & Turns', '#1c1c1c')], colored: [stripe('kicks', 'Blue Stripe — Kicks', '#2a6fdb')] } },
  { group: 'Intermediate', name: 'Green Belt', stripes: { black: [], colored: [stripe('kicks', 'Blue Stripe — Kicks', '#2a6fdb')] } },
  { group: 'Advanced', name: 'Senior Red Belt', stripes: { black: [], colored: [] } },
  { group: 'Black Belt', name: '2nd Degree Black Belt', stripes: { black: [], colored: [] } },
];
const window = {
  BELTS,
  formalRank: (r) => String(r == null ? '' : r).replace(/\bSr\.\s/g, 'Senior '),
  getStripeId: (st) => st.id,
};
const cp = { String, Number, Math, Object, Set, Promise, window };
vm.createContext(cp);
vm.runInContext(
  ['COMPASS_CLASS_REQ', 'CUBS_CLASS_REQ', 'BB_CLASS_REQ', 'CLASSAVG_DAYS'].map(liftConst).join('\n') + '\n' +
  ['compassRankName', 'compassBelt', 'studentGroup', 'classTarget', 'classStartFor', 'countClasses',
   'compassStripesFor', 'compassStripeWord', 'compassStripeBars', 'classAvgFrom'].map(lift).join('\n') + '\nasync ' + lift('sbAll'), cp);

let failed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const group = (program, rank) => cp.studentGroup({ program, rank });

test('a student is counted by the rank on record, however the program is written', () => {
  assert.equal(group('TKD', 'Senior Orange Belt'), 'color');
  assert.equal(group('TKD', 'Sr. Orange Belt'), 'color');
  assert.equal(group(null, 'White Belt'), 'color');
  assert.equal(group('TKD', '2nd Degree Black Belt'), 'black');
  assert.equal(group('Cubs', 'Cub Green Belt'), 'cubs');
  assert.equal(group(null, 'Cub White Belt'), 'cubs');
  assert.equal(group('Cubs', 'Cub Black Belt'), 'cubs');
});

test('no rank, or another program, is in no group', () => {
  assert.equal(group(null, null), '');
  assert.equal(group('Kickboxing', 'White Belt'), '');
  assert.equal(group('Little Kickers', null), '');
  assert.equal(group('TKD', 'Not A Belt'), '');
});

test('class targets: 12, 14, 16, 18 for black belts, 12 for Cubs, none for White', () => {
  assert.equal(cp.classTarget({ rank: 'Senior Orange Belt' }, 'color'), 12);
  assert.equal(cp.classTarget({ rank: 'Green Belt' }, 'color'), 14);
  assert.equal(cp.classTarget({ rank: 'Senior Red Belt' }, 'color'), 16);
  assert.equal(cp.classTarget({ rank: 'White Belt' }, 'color'), 0);
  assert.equal(cp.classTarget({ rank: '2nd Degree Black Belt' }, 'black'), 18);
  assert.equal(cp.classTarget({ rank: 'Cub Green Belt' }, 'cubs'), 12);
});

test('classes count from the day the belt was earned, or the cycle start with no date', () => {
  const students = [{ id: 'a', last_tested_date: '2027-01-10' }, { id: 'b', last_tested_date: null }];
  const rows = [
    { student_id: 'a', class_date: '2027-01-09' }, { student_id: 'a', class_date: '2027-01-10' }, { student_id: 'a', class_date: '2027-02-01' },
    { student_id: 'b', class_date: '2026-12-31' }, { student_id: 'b', class_date: '2027-01-02' },
    { student_id: 'somebody-else', class_date: '2027-02-01' },
  ];
  const n = cp.countClasses(students, rows, '2027-01-01', '2026-11-01');
  assert.equal(n.a, 2);
  assert.equal(n.b, 1);
  assert.equal(Object.keys(n).length, 2);
  assert.equal(cp.countClasses([{ id: 'c' }], [{ student_id: 'c', class_date: '2026-12-01' }], '', '2026-11-01').c, 1);
});

test('a stripe bar counts the stripes saved against the belt the student wears now', () => {
  const students = [{ id: 'a', rank: 'White Belt' }, { id: 'b', rank: 'Sr. Orange Belt' }, { id: 'c', rank: 'Green Belt' }];
  const earned = new Set(['a|White Belt|kicks', 'b|Senior Orange Belt|stances', 'c|Senior Orange Belt|kicks']);
  const bars = Array.from(cp.compassStripeBars(students, earned));
  const kicks = bars.find(b => b.cat === 'kicks'), stances = bars.find(b => b.cat === 'stances');
  assert.equal(kicks.earned + '/' + kicks.total, '1/3');
  assert.equal(stances.earned + '/' + stances.total, '1/2');
  assert.equal(kicks.label, 'Kicks');
  assert.equal(stances.label, 'Stances');
});

test('a class average is its check-ins over the days it had any', () => {
  const rows = [];
  const add = (label, date, n) => { for (let i = 0; i < n; i++) rows.push({ class_label: label, class_date: date }); };
  add('Juniors · WHI-ORG  TUE 4:30', '2027-01-05', 4);
  add('Juniors · WHI-ORG  TUE 4:30', '2027-01-12', 7);
  add('Juniors  SAT 10:00', '2027-01-09', 3);
  add('No day or time here', '2027-01-09', 5);
  const avg = cp.classAvgFrom(rows);
  assert.equal(avg['1-4:30'].avg, 5.5);
  assert.equal(avg['1-4:30'].classes, 2);
  assert.equal(avg['5-10:00'].avg, 3);
  assert.equal(Object.keys(avg).length, 2);
});

test('a long list is read past the first 1000 rows', async () => {
  const all = Array.from({ length: 2300 }, (_, i) => ({ id: i }));
  const calls = [];
  const out = await cp.sbAll(() => ({ range: (a, b) => { calls.push(a + '-' + b); return Promise.resolve({ data: all.slice(a, b + 1), error: null }); } }));
  assert.equal(out.data.length, 2300);
  assert.deepEqual(calls, ['0-999', '1000-1999', '2000-2999']);
  const bad = await cp.sbAll(() => ({ range: () => Promise.resolve({ data: null, error: { message: 'no' } }) }));
  assert.equal(bad.data, null);
});

test('no rank or stripe list is typed into the planner, and nothing waits on a hand-fed file', () => {
  ['COMPASS_RANK_ORDER', 'BB_RANK_ORDER', 'CUBS_RANK_ORDER', 'COMPASS_STRIPE_TYPES', '_compassData', "'Sr. Yellow Belt'", 'on_pace'].forEach(w =>
    assert.ok(!page.includes(w), w + ' is gone'));
  assert.ok(page.includes("sb.from('attendance').select('student_id,class_date')"));
  assert.ok(page.includes('loadTeamWeeks(), loadClassAvg()'));
  assert.ok(page.includes('cellAvgHtml(tmpl)'));
});

test('an instructor or assistant on the team gets the tabs; only somebody who may award can log a stripe', () => {
  assert.ok(page.includes("const staffTabs = accountIsAdmin || currentRole === 'instructor' || teamKind === 'instructor' || teamKind === 'assistant';"));
  assert.ok(page.includes("sb.rpc('my_team_access')"));
  assert.ok(!page.includes("sb.from('students')"), 'Compass and Progress read the one student list');
  assert.equal(page.split("sb.rpc('team_students')").length - 1, 2);
  const toggle = lift('toggleProgStripe');
  assert.ok(toggle.indexOf('if(!canAwardStripes) return;') > 0 && toggle.indexOf('if(!canAwardStripes) return;') < toggle.indexOf('student_stripes'));
  assert.ok(page.includes("(!canAwardStripes ? '' : '<button class=\"prog-log-btn "));
});

test('the averages exist before the grid is first drawn (it draws while the page loads)', () => {
  const at = page.indexOf('let CLASSAVG = {};');
  assert.ok(at > 0 && at < page.indexOf('function buildGrid('));
});

(async () => {
  for (const [name, fn] of tests) {
    try { await fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.log('  FAIL ' + name); console.log(e); }
  }
  console.log(failed ? failed + ' failed' : tests.length + ' passed');
  process.exit(failed ? 1 : 0);
})();
