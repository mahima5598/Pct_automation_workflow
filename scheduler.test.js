import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { courts, scheduleSeason, weeklyCapacity } from './scheduler.js';

function application(id, options = {}) {
  return {
    id,
    members: Array.from({ length: 4 }, (_, index) => ({
      name: `Fictional ${id} ${index}`,
      memberNumber: `${id}-${index}`,
    })),
    leaderEmail: `${id}@example.invalid`,
    locationPreferences: ['north', 'south', 'east'],
    choices: Array.from({ length: 6 }, (_, index) => ({
      day: index + 1, start: '18:00', hours: 2,
    })),
    ...options,
  };
}

function input(applications, options = {}) {
  return {
    season: { start: '2026-10-01', end: '2027-04-30' },
    applications,
    seed: 'test-lottery',
    ...options,
  };
}

test('capacity reflects individual courts and daily two-hour remainders', () => {
  assert.equal(courts.length, 14);
  assert.deepEqual(weeklyCapacity(), {
    byLocation: [
      { locationId: 'north', courtHours: 476, twoHourSessions: 224 },
      { locationId: 'south', courtHours: 714, twoHourSessions: 336 },
      { locationId: 'east', courtHours: 448, twoHourSessions: 224 },
    ],
    courtHours: 1638,
    twoHourSessions: 784,
  });
});

test('seeded shuffle is repeatable, preserves every form, and is not input order', () => {
  const forms = Array.from({ length: 30 }, (_, index) => application(`group-${index}`));
  const original = structuredClone(forms);
  const first = scheduleSeason(input(forms));
  assert.deepEqual(first, scheduleSeason(input(forms)));
  assert.deepEqual(forms, original);
  assert.deepEqual([...first.lotteryOrder].sort(), forms.map((form) => form.id).sort());
  assert.notDeepEqual(first.lotteryOrder, forms.map((form) => form.id));
  assert.notDeepEqual(first.lotteryOrder, scheduleSeason(input(forms, { seed: 'different' })).lotteryOrder);
  const unseededInput = input(forms);
  delete unseededInput.seed;
  const unseeded = scheduleSeason(unseededInput);
  assert.equal(unseeded.seed, null);
  assert.deepEqual([...unseeded.lotteryOrder].sort(), forms.map((form) => form.id).sort());
});

test('finishes each application before the next, and location preference is secondary to time choice', () => {
  const forms = Array.from({ length: 16 }, (_, index) => application(`group-${index}`));
  const result = scheduleSeason(input(forms));
  assert.deepEqual(result.assignments.map((item) => item.applicationId), result.lotteryOrder);
  assert.deepEqual(result.assignments.slice(0, 14).map((item) => item.choicePriority), Array(14).fill(1));
  assert.equal(result.assignments[4].locationId, 'south');
  assert.equal(result.assignments[10].locationId, 'east');
  assert.equal(result.assignments[14].choicePriority, 2);
  assert.equal(result.assignments[14].courtId, 'north-court-1');
  assert.equal(result.assignments[15].courtId, 'north-court-2');
  assert.equal(result.assignments[15].choicePriority, 2);
});

test('one blocked occurrence rejects a court for the entire season', () => {
  const result = scheduleSeason(input([application('one')], {
    blocked: [{ courtId: 'north-court-1', date: '2027-03-15', start: '19:00', end: '20:00' }],
  }));
  const assignment = result.assignments[0];
  assert.equal(assignment.courtId, 'north-court-2');
  assert.equal(assignment.dates[0], '2026-10-05');
  assert.equal(assignment.dates.at(-1), '2027-04-26');
  assert.equal(assignment.dates.length, 30);
  assert.ok(assignment.dates.every((date) => new Date(`${date}T00:00:00Z`).getUTCDay() === 1));
});

test('exact closing boundaries and both hours must be on one court', () => {
  const choices = Array.from({ length: 6 }, (_, index) => ({ day: index + 1, start: '22:00', hours: 2 }));
  const result = scheduleSeason(input([application('one', {
    choices, locationPreferences: ['east', 'north', 'south'],
  })], {
    blocked: [
      { courtId: 'north-court-1', date: '2026-10-05', start: '22:00', end: '23:00' },
      { courtId: 'north-court-2', date: '2026-10-05', start: '23:00', end: '24:00' },
    ],
  }));
  assert.equal(result.assignments[0].courtId, 'north-court-3');
  assert.equal(result.assignments[0].end, '24:00');
  assert.equal(result.assignments[0].locationPriority, 2);
});

test('PDF singles rule allows one-hour prime time and weekend two-hour prime time', () => {
  for (const [start, hours] of [['16:00', 2], ['17:00', 1], ['22:00', 2]]) {
    const form = application('single');
    form.members = form.members.slice(0, 2);
    form.choices = form.choices.map((choice) => ({ ...choice, start, hours }));
    assert.equal(scheduleSeason(input([form])).summary.assigned, 1);
  }
  for (const start of ['17:00', '18:00', '21:00']) {
    const form = application('single');
    form.members = form.members.slice(0, 2);
    form.choices[0] = { day: 1, start, hours: 2 };
    assert.throws(() => scheduleSeason(input([form])), /two-hour singles cannot overlap/);
  }
  for (const [day, hours] of [[1, 1], [5, 1], [0, 2], [6, 2]]) {
    const form = application('single');
    form.members = form.members.slice(0, 2);
    form.choices = [
      { day, start: '18:00', hours },
      { day, start: '19:00', hours },
      { day, start: '20:00', hours },
    ];
    assert.equal(scheduleSeason(input([form])).summary.assigned, 1);
  }
});

test('accepts three through six choices and rejects incomplete or excessive forms', () => {
  for (let count = 3; count <= 6; count++) {
    const form = application('one');
    form.choices = form.choices.slice(0, count);
    assert.equal(scheduleSeason(input([form])).summary.assigned, 1);
  }
  for (const count of [2, 7]) {
    const form = application('one');
    form.choices = Array.from({ length: count }, (_, day) => ({ day, start: '18:00', hours: 2 }));
    assert.throws(() => scheduleSeason(input([form])), /three to six/);
  }
});
test('shared members prevent simultaneous assignments but permit different times', () => {
  const forms = [application('one'), application('two')];
  forms[1].members[0].memberNumber = forms[0].members[0].memberNumber;
  const result = scheduleSeason(input(forms));
  assert.equal(result.assignments[0].day, 1);
  assert.equal(result.assignments[1].day, 2);
  assert.match(result.assignments[1].attempts[0].reason, /member/);
  forms[1].choices[0].start = '20:00';
  const adjacent = scheduleSeason(input(forms));
  assert.equal(adjacent.assignments[0].day, 1);
  assert.equal(adjacent.assignments[1].day, 1);
});

test('unlimited forms are accounted for, with no court overlaps or invented choices', () => {
  const forms = Array.from({ length: 1700 }, (_, index) => application(`group-${index}`));
  const result = scheduleSeason(input(forms));
  assert.deepEqual(result.summary, { applications: 1700, assigned: 84, waitlisted: 1616 });
  assert.equal(new Set(result.assignments.map((item) => `${item.courtId}/${item.day}/${item.start}`)).size, 84);
  assert.deepEqual(result.waitlist.map((item) => item.applicationId), result.lotteryOrder.slice(84));
  assert.ok(result.waitlist.every((item) => item.attempts.length === 6));
});

test('actual season boundaries, absent weekdays, and outside-season blocks', () => {
  const result = scheduleSeason(input([application('one')], {
    season: { start: '2026-10-04', end: '2026-10-05' },
    blocked: [{ courtId: 'north-court-1', date: '2026-10-12', start: '18:00', end: '20:00' }],
  }));
  assert.equal(result.assignments[0].courtId, 'north-court-1');
  assert.deepEqual(result.assignments[0].dates, ['2026-10-05']);
  const absent = scheduleSeason(input([application('one')], {
    season: { start: '2026-10-04', end: '2026-10-04' },
  }));
  assert.equal(absent.waitlist.length, 1);
  assert.match(absent.waitlist[0].attempts[0].reason, /weekday/);
  const finalDate = scheduleSeason(input([], {
    season: { start: '9999-12-31', end: '9999-12-31' },
  }));
  assert.equal(finalDate.summary.applications, 0);
});

test('defaults leader to first member or accepts an explicit group member', () => {
  const form = application('one');
  assert.deepEqual(scheduleSeason(input([form])).assignments[0].leader, {
    name: form.members[0].name, memberNumber: form.members[0].memberNumber, email: form.leaderEmail,
  });
  form.leaderMemberNumber = form.members[2].memberNumber;
  assert.equal(scheduleSeason(input([form])).assignments[0].leader.name, form.members[2].name);
});

test('malformed forms, rules and inventory fail explicitly', () => {
  const mutations = [
    [(value) => { value.season.start = '2026-02-30'; }, /real calendar date/],
    [(value) => { value.season.end = '2025-01-01'; }, /must not follow/],
    [(value) => { value.applications.push(value.applications[0]); }, /IDs must be unique/],
    [(value) => { value.applications[0].choices.length = 2; }, /three to six/],
    [(value) => { value.applications[0].choices[1] = value.applications[0].choices[0]; }, /distinct/],
    [(value) => { value.applications[0].choices[0].hours = 1; }, /doubles require/],
    [(value) => { value.applications[0].choices[0].start = '23:00'; }, /outside club hours/],
    [(value) => { value.applications[0].choices[0].start = '07:30'; }, /hourly time/],
    [(value) => { value.applications[0].choices[0].day = 7; }, /day must be/],
    [(value) => { value.applications[0].members[0].memberNumber = 123; }, /string/],
    [(value) => { value.applications[0].members[1] = value.applications[0].members[0]; }, /duplicate members/],
    [(value) => { value.applications[0].leaderMemberNumber = 'nonmember'; }, /leader must belong/],
    [(value) => { value.applications[0].leaderMemberNumber = null; }, /leader must belong/],
    [(value) => { value.applications[0].leaderEmail = 'invalid'; }, /invalid leader email/],
    [(value) => { value.applications[0].locationPreferences = ['north', 'north', 'east']; }, /rank/],
    [(value) => { value.blocked = [{ courtId: 'bad' }]; }, /unknown court/],
    [(value) => { value.blocked = null; }, /blocked must be an array/],
    [(value) => { value.blocked = [{ courtId: 'east-court-11', date: '2026-10-01', start: '22:00', end: '24:00' }]; }, /outside court hours/],
  ];
  for (const [mutate, expected] of mutations) {
    const value = input([application('one')]);
    mutate(value);
    assert.throws(() => scheduleSeason(value), expected);
  }
});

test('CLI writes a persistent private result and refuses to overwrite it', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'pct-lottery-test-'));
  try {
    const output = join(directory, 'result.json');
    const run = () => spawnSync(process.execPath, ['cli.js', 'example.json', output], { encoding: 'utf8' });
    const first = run();
    assert.equal(first.status, 0, first.stderr);
    const content = await readFile(output, 'utf8');
    assert.equal(JSON.parse(content).summary.assigned, 1);
    assert.equal((await stat(output)).mode & 0o777, 0o600);
    const second = run();
    assert.equal(second.status, 1);
    assert.match(second.stderr, /Scheduling failed:.*EEXIST/);
    assert.equal(await readFile(output, 'utf8'), content);
    const badUsage = spawnSync(process.execPath, ['cli.js'], { encoding: 'utf8' });
    assert.equal(badUsage.status, 1);
    assert.match(badUsage.stderr, /Usage:/);
  } finally {
    await rm(directory, { recursive: true });
  }
});
