// My Schedule, the planner's tab for a person's own things (owner,
// 2026-12-12): their classes, their hours with no dollars, and the
// availability form, one at a time. Node 24+: node tests/my-schedule.test.js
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
const cp = { String, Number, Date, Math, TV_DAYS: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] };
vm.createContext(cp);
vm.runInContext(['tvEsc', 'tvDate', 'tvMonth', 'tvJobWord', 'tvShortDay', 'tvDow', 'fmtTimeAMPM', 'msYmd', 'msRange', 'msClassesHtml', 'msHoursHtml'].map(lift).join('\n'), cp);

const cls = (date, h, m, label, duration, job) => ({ class_date: date, time: h + ':' + m, time_h: h, time_m: m, label, duration, job });
const ROWS = [
  cls('2026-12-08', 16, 30, 'Early', 45, 'lead'),     // already past on the 12th
  cls('2026-12-15', 16, 30, 'Early', 45, 'lead'),
  cls('2026-12-15', 18, 15, 'Late', 60, 'assist'),
  cls('2027-01-05', 16, 0, 'First', 30, 'assist'),
];
let failed = 0;
const test = (name, fn) => { try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.log('  FAIL ' + name); console.log(e); } };

test('the range is this month through the end of next month, across a year end', () => {
  assert.deepEqual({ ...cp.msRange('2026-12-12') }, { from: '2026-12-01', to: '2027-01-31' });
  assert.deepEqual({ ...cp.msRange('2027-01-31') }, { from: '2027-01-01', to: '2027-02-28' });
});

test('a date knows its weekday, Monday first', () => {
  assert.equal(cp.tvDow('2026-12-15'), 1);   // Tuesday
  assert.equal(cp.tvDow('2026-12-13'), 6);   // Sunday
});

test('my classes list from today on, one line a class, the date once a day', () => {
  const h = cp.msClassesHtml(ROWS, '2026-12-12');
  assert.ok(h.includes('<th>Date</th><th>Time</th><th>Class</th><th>Role</th>'));
  assert.ok(!h.includes('12/08'), 'a class already taught is not listed');
  assert.ok(h.includes('<tr class="new"><td>Tue 12/15</td><td>4:30 PM</td><td>Early</td><td>Lead</td></tr>'));
  assert.ok(h.includes('<tr><td></td><td>6:15 PM</td><td>Late</td><td>Assist</td></tr>'));
  assert.ok(h.includes('<td>Tue 01/05</td><td>4:00 PM</td><td>First</td><td>Assist</td>'));
});

test('nothing placed says so', () => {
  assert.ok(cp.msClassesHtml([], '2026-12-12').includes('You are not on the schedule yet.'));
  assert.ok(cp.msClassesHtml(null, '2026-12-12').includes('You are not on the schedule yet.'));
});

test('hours add up by month, the whole month, and never show money', () => {
  const h = cp.msHoursHtml(ROWS, cp.msRange('2026-12-12'));
  assert.ok(h.includes('<th>Month</th><th>Classes</th><th>Hours</th>'));
  // December: 45 + 45 + 60 minutes = 2.5 hours over 3 classes.
  assert.ok(h.includes('<td>December 2026</td><td>3</td><td>2.5</td>'));
  assert.ok(h.includes('<td>January 2027</td><td>1</td><td>0.5</td>'));
  assert.ok(!/\$|pay|rate/i.test(h));
});

test('a month with nothing shows zero', () => {
  const h = cp.msHoursHtml([], cp.msRange('2026-12-12'));
  assert.ok(h.includes('<td>December 2026</td><td>0</td><td>0</td>'));
});

test('the tab is in the planner and shows one thing at a time', () => {
  assert.ok(page.includes('id="tab-mysched"'));
  assert.ok(page.includes('id="screen-mysched"'));
  assert.ok(page.includes("[['classes','My classes'],['hours','My hours'],['avail','Availability']]"));
  assert.ok(page.includes("sb.rpc('my_team_classes'"));
  assert.ok(!page.includes('pay_cents'), 'the planner never asks for pay');
});

if (failed) { console.log(failed + ' failed'); process.exit(1); }
console.log('my-schedule: all passed');
