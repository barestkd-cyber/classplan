/* ============================================================================
 * Who may write a class's plan (owner, 2026-12-12)
 * ----------------------------------------------------------------------------
 * Plain Node, no dependencies. Run from the classplan repo root:
 *     node tests/accounts.test.js
 *
 * "People should only be able to edit or plan the class that they are
 * scheduled as the lead. And even then, I should be able to lock some."
 *
 * The lead comes from the CRM Schedule, by account, never by name. The
 * planner's own older assignment still shows a name and lets nobody edit.
 * The owner can lock a plan: its lead can read it and not change it. The
 * database enforces the same rule (class_week_is_mine and the lock guard);
 * these pull the real functions out of the page.
 * ========================================================================== */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); console.log('  ok   ' + name); passed++; }
  catch (e) { console.error('  FAIL ' + name + '\n       ' + (e && e.message)); failed++; process.exitCode = 1; }
}

function grab(name) {
  let i = src.indexOf('function ' + name + '(');
  if (i === -1) throw new Error('function ' + name + ' not found in index.html');
  if (src.slice(i - 6, i) === 'async ') i -= 6; // keep async, or await will not parse
  let d = 0;
  for (let k = src.indexOf('{', i); k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1);
  }
  throw new Error('unterminated ' + name);
}

const ME = 'u-me', OTHER = 'u-other', OWNER = 'u-owner';
const CLASS_A = { day: 0, time: '5:45', label: 'Class A', defaultInstructor: 'Sample One', defaultInstructorId: ME };
// Monday 2026-11-02 is week 0 here; the Monday after is week 1.
const MONDAYS = ['2026-11-02', '2026-11-09'];
const row = (date, time, job, name, mine, account) => ({ class_date: date, time, job, slot: 1, name, mine: !!mine, account_id: account || null });

function page(extra) {
  const upserts = [], toasts = [];
  const ctx = vm.createContext(Object.assign({
    viewAs: null, isAdmin: false, myAccount: { id: ME, name: 'Sample One' },
    currentRole: 'student', isPlannerAccount: false, accountIsAdmin: false,
    planData: {}, currentEntry: null, currentWeekOffset: 0, TEAMWK: {}, SCHEDULE_TEMPLATE: [CLASS_A],
    getWeekStart: () => new Date(2026, 10, 2),
    showToast: m => toasts.push(m), console: { error() {} },
    sb: { from: () => ({ upsert: async r => { upserts.push(r); return { error: null }; } }) },
  }, extra || {}));
  vm.runInContext(['actingId', 'actingName', 'teamSlot', 'teamIsMe', 'leadsClass', 'entryWeek', 'isMine', 'isLocked',
    'canEditEntry', 'slotInstructor', 'claimInheritedWeek', 'cpIsStaff', 'saveSlot', 'parseSlotKey', 'localYMD', 'slotKey',
    'teamWeeksFrom', 'cellAssistHtml', 'modalTeamHtml'].map(grab).join('\n'), ctx);
  return { ctx, upserts, toasts };
}
const entry = (extra) => Object.assign({ day: 0, time: '5:45', weekOffset: 0 }, extra || {});

(async () => {
  await test('the CRM Schedule is read into weeks, then classes, then people', () => {
    const { ctx } = page();
    const wk = ctx.teamWeeksFrom([
      row('2026-11-02', '5:45', 'lead', 'Sample O', true),
      row('2026-11-02', '5:45', 'assist', 'Second P'),
      row('2026-11-02', '5:45', 'help', 'Third Q'),
      row('2026-11-10', '4:30', 'lead', 'Second P'),      // the Tuesday of the week after
      row('2026-12-01', '4:30', 'lead', 'Second P'),      // a week the planner is not showing
    ], MONDAYS);
    assert.deepStrictEqual(Object.keys(wk), ['0', '1']);
    assert.deepStrictEqual(Array.from(wk[0]['0-5:45'].lead, x => x.name), ['Sample O']);
    assert.deepStrictEqual(Array.from(wk[0]['0-5:45'].assist, x => x.name), ['Second P']);
    assert.deepStrictEqual(Array.from(wk[0]['0-5:45'].help, x => x.name), ['Third Q']);
    assert.deepStrictEqual(Array.from(wk[1]['1-4:30'].lead, x => x.name), ['Second P']);
  });

  await test('a name from the schedule cannot carry markup into the page', () => {
    const { ctx } = page();
    const wk = ctx.teamWeeksFrom([row('2026-11-02', '5:45', 'lead', '<b>Sam</b> "O" & co')], MONDAYS);
    assert.strictEqual(wk[0]['0-5:45'].lead[0].name, 'bSam/b O  co');
  });

  await test('only the lead on a class owns its plan', () => {
    const { ctx } = page();
    ctx.TEAMWK = ctx.teamWeeksFrom([
      row('2026-11-02', '5:45', 'lead', 'Sample O', true),
      row('2026-11-09', '5:45', 'assist', 'Sample O', true),
    ], MONDAYS);
    assert.strictEqual(ctx.isMine(entry()), true, 'lead this week');
    assert.strictEqual(ctx.canEditEntry(entry()), true);
    assert.strictEqual(ctx.isMine(entry({ weekOffset: 1 })), false, 'assisting is not leading');
    assert.strictEqual(ctx.canEditEntry(entry({ weekOffset: 1 })), false);
    assert.strictEqual(ctx.isMine(entry({ time: '4:30' })), false, 'a class nobody placed me on');
  });

  await test("the planner's own older assignment lets nobody edit", () => {
    const { ctx } = page();
    // Regular instructor on the class, and written on the week, but not the lead in the CRM.
    assert.strictEqual(ctx.isMine(entry({ instructor: 'Sample One', instructorId: ME })), false);
    assert.strictEqual(ctx.canEditEntry(entry({ instructor: 'Sample One', instructorId: ME })), false);
  });

  await test('a locked plan cannot be changed by its lead; the owner still can', () => {
    const { ctx } = page();
    ctx.TEAMWK = ctx.teamWeeksFrom([row('2026-11-02', '5:45', 'lead', 'Sample O', true)], MONDAYS);
    ctx.planData['0-0-5:45'] = { status: 'reviewed', planId: '0-0-5:45', locked: true };
    assert.strictEqual(ctx.isLocked(entry()), true);
    assert.strictEqual(ctx.canEditEntry(entry()), false);
    assert.ok(ctx.modalTeamHtml(entry()).includes('Locked'));
    const owner = page({ isAdmin: true, accountIsAdmin: true, myAccount: { id: OWNER, name: 'Owner' } }).ctx;
    owner.planData['0-0-5:45'] = { status: 'reviewed', planId: '0-0-5:45', locked: true };
    assert.strictEqual(owner.canEditEntry(entry()), true);
  });

  await test('the owner edits a class with no lead placed; nobody else does', () => {
    assert.strictEqual(page({ isAdmin: true, accountIsAdmin: true }).ctx.canEditEntry(entry()), true);
    assert.strictEqual(page().ctx.canEditEntry(entry()), false);
  });

  await test("the owner previewing somebody sees that person's lead classes as theirs", () => {
    const { ctx } = page({ myAccount: { id: OWNER, name: 'Owner' }, accountIsAdmin: true, viewAs: { id: OTHER, name: 'Second Person' } });
    ctx.TEAMWK = ctx.teamWeeksFrom([
      row('2026-11-02', '5:45', 'lead', 'Second P', true, OTHER),   // mine is about the owner's own sign-in, not the preview
      row('2026-11-02', '4:30', 'lead', 'Sample O', true, OWNER),
    ], MONDAYS);
    assert.strictEqual(ctx.isMine(entry()), true);
    assert.strictEqual(ctx.isMine(entry({ time: '4:30' })), false);
    assert.strictEqual(ctx.actingName(), 'Second Person');
  });

  await test('the name on a class is the lead from the CRM when the week has one', () => {
    const { ctx } = page();
    ctx.TEAMWK = ctx.teamWeeksFrom([
      row('2026-11-02', '5:45', 'lead', 'Second P'), row('2026-11-02', '5:45', 'lead', 'Sample O', true),
      row('2026-11-02', '5:45', 'assist', 'Third Q'),
    ], MONDAYS);
    const who = ctx.slotInstructor({ instructor: 'Old Name', instructorId: OTHER }, CLASS_A, 0);
    assert.strictEqual(who.name, 'Second P, Sample O');
    assert.strictEqual(who.id, ME);
    assert.ok(ctx.cellAssistHtml(0, CLASS_A).includes('Third Q'));
    assert.ok(ctx.modalTeamHtml(entry()).includes('Assist Third Q'));
  });

  await test('with no lead in the CRM the older name still shows', () => {
    const { ctx } = page();
    assert.deepStrictEqual({ ...ctx.slotInstructor({ status: 'none', instructor: '', planId: null }, CLASS_A, 0) }, { id: ME, name: 'Sample One' });
    assert.strictEqual(ctx.slotInstructor({ instructor: 'Second Person', instructorId: OTHER }, CLASS_A, 0).id, OTHER);
    assert.strictEqual(ctx.cellAssistHtml(0, CLASS_A), '');
  });

  await test('a lead saving a plan is written on it as its author', () => {
    const { ctx } = page({ currentEntry: { instructor: 'Second P', instructorId: null } });
    const pd = { status: 'none', instructor: 'Second Person', instructorId: OTHER, planId: null };
    ctx.claimInheritedWeek(pd);
    assert.strictEqual(pd.instructorId, ME);
    assert.strictEqual(pd.instructor, 'Sample One');
  });

  await test('the owner saving a plan leaves the name on the week alone', () => {
    const { ctx } = page({ isAdmin: true, accountIsAdmin: true, currentEntry: { instructor: 'Sample One', instructorId: ME } });
    const pd = { status: 'none', instructor: 'Second Person', instructorId: OTHER, planId: null };
    ctx.claimInheritedWeek(pd);
    assert.strictEqual(pd.instructorId, OTHER);
  });

  await test('the saved row carries instructor_id for the database to check, and no lock from a lead', async () => {
    const { ctx, upserts } = page();
    ctx.planData['0-0-5:45'] = { status: 'draft', instructor: 'Sample One', instructorId: ME, planId: '0-0-5:45', locked: true };
    await ctx.saveSlot('0-0-5:45');
    assert.strictEqual(upserts.length, 1);
    assert.strictEqual(upserts[0].instructor_id, ME);
    assert.strictEqual(upserts[0].week_start, '2026-11-02');
    assert.ok(!('locked' in upserts[0]), 'a lead never sends the lock');
  });

  await test("the owner's save carries the lock", async () => {
    const { ctx, upserts } = page({ isAdmin: true, accountIsAdmin: true });
    ctx.planData['0-0-5:45'] = { status: 'reviewed', planId: '0-0-5:45', locked: true };
    await ctx.saveSlot('0-0-5:45');
    assert.strictEqual(upserts[0].locked, true);
  });

  await test('a refused save says so instead of failing silently', async () => {
    const { ctx, toasts } = page({
      sb: { from: () => ({ upsert: async () => ({ error: { code: '42501', message: 'new row violates row-level security policy' } }) }) },
    });
    ctx.planData['0-0-5:45'] = { status: 'draft', instructor: 'Sample One', instructorId: ME };
    await ctx.saveSlot('0-0-5:45');
    assert.ok(toasts.some(t => /not the lead on this class, or the plan is locked/.test(t)), toasts.join(' | '));
  });

  await test('the lock button is the owner\'s, and editing goes through one check', () => {
    assert.ok(src.includes("if (accountIsAdmin && isAdmin && !entry.isArchived) {"));
    assert.ok(src.includes('const canEdit = canEditEntry(entry);'));
    assert.ok(src.includes('const canPlan = canEditEntry(entry);'));
    assert.ok(!src.includes('isAdmin || isMine(entry)'));
    assert.ok(/function openPlanEntry\(entry\) \{\s+if \(!canEditEntry\(entry\)\)/.test(src));
  });

  await test('the planner has no Assign button of its own: the CRM Schedule decides (owner, 2026-12-12)', () => {
    assert.ok(!/openReassignPanel|doReassign|doUnassign|setRegularInstructor/.test(src));
    assert.ok(!src.includes("(isAdmin ? 'Assign' : '—')"));
  });

  await test('a class planner account gets in; a student does not', () => {
    assert.strictEqual(page({ isPlannerAccount: true }).ctx.cpIsStaff(), true);
    assert.strictEqual(page().ctx.cpIsStaff(), false);
    assert.strictEqual(page({ currentRole: 'admin' }).ctx.cpIsStaff(), true);
  });

  await test('admin comes from the account: the old PIN is gone', () => {
    assert.ok(!/pin\s*!==\s*'1234'/.test(src), 'a typed PIN must not make anyone an admin');
    assert.ok(/isAdmin = accountIsAdmin/.test(src));
  });

  await test('no ownership check compares the name on the header chip', () => {
    assert.ok(!src.includes("=== document.getElementById('userChip').textContent"));
  });

  console.log('accounts: ' + passed + ' passed, ' + failed + ' failed');
})();
