// The team's page: the classes somebody is in, then the whole schedule
// (owner, 2026-12-12). Node 24+: node tests/team-schedule.test.js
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
const cp = { String, Number, Date, Math, TV: { sched: null }, TV_DAYS: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] };
vm.createContext(cp);
vm.runInContext(['tvEsc', 'tvDate', 'tvSelect', 'tvAddDays', 'tvJobWord', 'tvSchedMine', 'tvSchedWeeks', 'tvSchedHtml'].map(lift).join('\n'), cp);

// day: 0 = Monday. Tuesday 2027-01-05 and the Tuesday after.
const cls = (time, label, mine, lead, assist, help) => ({ time, label, duration: 45, mine: mine || '', lead: lead || [], assist: assist || [], help: help || [] });
const DAYS = [
  { date: '2027-01-05', day: 1, classes: [cls('4:30 PM', 'Early', 'assist', ['Ann B'], ['Me M']), cls('6:15 PM', 'Late', '', ['Cy D'])] },
  { date: '2027-01-12', day: 1, classes: [cls('4:30 PM', 'Early', '', ['Ann B']), cls('6:15 PM', 'Late', 'lead', ['Me M'], [], ['Kid K'])] },
];
let failed = 0;
const test = (name, fn) => { try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.log('  FAIL ' + name); console.log(e); } };

test('my classes are the ones marked mine, in date order, with what I do there', () => {
  const mine = Array.from(cp.tvSchedMine(DAYS)).map((r) => r.date + ' ' + r.time + ' ' + r.job);
  assert.deepEqual(mine, ['2027-01-05 4:30 PM assist', '2027-01-12 6:15 PM lead']);
  assert.equal(cp.tvJobWord('lead'), 'Lead');
  assert.equal(cp.tvJobWord('assist'), 'Assist');
  assert.equal(cp.tvJobWord('help'), 'Help');
});

test('the whole schedule is shown a week at a time, Monday first', () => {
  assert.deepEqual(Array.from(cp.tvSchedWeeks(DAYS)), ['2027-01-04', '2027-01-11']);
});

test('nothing loaded shows nothing; nothing posted says so', () => {
  cp.TV.sched = null;
  assert.equal(cp.tvSchedHtml(), '');
  cp.TV.sched = [];
  assert.ok(cp.tvSchedHtml().includes('Nothing has been posted yet.'));
});

test('the page lists my classes first, then everybody for the week picked', () => {
  cp.TV.sched = DAYS; cp.TV.schedWeek = undefined;
  const h = cp.tvSchedHtml();
  assert.ok(h.indexOf('Your classes') < h.indexOf('Full schedule'));
  // My classes read as a table, one line a class: date, time, class, role.
  const sheet = h.slice(0, h.indexOf('Full schedule'));
  assert.ok(sheet.includes('<th>Date</th><th>Time</th><th>Class</th><th>Role</th>'));
  assert.ok(sheet.includes('<td>Tue 01/05</td><td>4:30 PM</td><td>Early</td><td>Assist</td>'));
  assert.ok(sheet.includes('<td>Tue 01/12</td><td>6:15 PM</td><td>Late</td><td>Lead</td>'));
  // The first week is picked; the second week's helper is not on screen.
  assert.equal(cp.TV.schedWeek, '2027-01-04');
  const full = h.slice(h.indexOf('Full schedule'));
  // A table too: a heading a day, then time, class, lead, assist. Mine is marked.
  assert.ok(full.includes('<th>Time</th><th>Class</th><th>Lead</th><th>Assist</th>'));
  assert.ok(full.includes('<tr class="day"><td colspan="4">Tuesday 01/05</td></tr>'));
  assert.ok(full.includes('<tr class="mine"><td>4:30 PM</td><td>Early</td><td>Ann B</td><td>Me M</td></tr>'));
  assert.ok(full.includes('<tr><td>6:15 PM</td><td>Late</td><td>Cy D</td><td></td></tr>'));
  assert.ok(!full.includes('Kid K'));
  cp.TV.schedWeek = '2027-01-11';
  assert.ok(cp.tvSchedHtml().includes('<tr class="mine"><td>6:15 PM</td><td>Late</td><td>Me M</td><td>Help Kid K</td></tr>'));
});

test('the page asks the function for the schedule and never for pay', () => {
  assert.ok(page.includes("tvCall({ action:'schedule' })"));
  const a = page.indexOf('function tvSchedHtml('), b = page.indexOf('function tvSchedPick(');
  assert.ok(!/pay|rate/i.test(page.slice(a, b)));
});

console.log(failed ? failed + ' failed' : 'all passed');
process.exit(failed ? 1 : 0);
