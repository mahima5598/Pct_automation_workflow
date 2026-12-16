import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { importForms, parseCsv } from './forms-import.js';
import { scheduleSeason } from './scheduler.js';

const headers = [
  'ID', 'Court type', 'Membership category',
  ...Array.from({ length: 4 }, (_, i) => [`Player ${i + 1} name`, `Player ${i + 1} membership number`]).flat(),
  'Leader phone', 'Leader email', 'Location order', 'Declaration', 'Special request',
  ...Array.from({ length: 6 }, (_, i) => [`Choice ${i + 1} day`, `Choice ${i + 1} start`, `Choice ${i + 1} hours`]).flat(),
];
const config = {
  season: { start: '2026-10-01', end: '2027-04-30' },
  approvedResponseIds: ['1'],
  seed: 'test',
};
function form(id = '1') {
  const result = {
    ID: id, 'Court type': 'Doubles', 'Membership category': 'Renewing',
    'Leader phone': '416-555-0101', 'Leader email': 'fictional@example.invalid',
    'Location order': 'North > South > East', Declaration: 'I agree', 'Special request': '',
  };
  for (let i = 1; i <= 4; i++) {
    result[`Player ${i} name`] = `Player ${i}`;
    result[`Player ${i} membership number`] = `00${id}${i}`;
  }
  for (let i = 1; i <= 3; i++) {
    result[`Choice ${i} day`] = ['Monday', 'Tuesday', 'Wednesday'][i - 1];
    result[`Choice ${i} start`] = '18:00';
    result[`Choice ${i} hours`] = '2';
  }
  return result;
}
function csv(forms, columns = headers) {
  const encode = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
  return [columns.map(encode).join(','), ...forms.map((row) =>
    columns.map((column) => encode(row[column])).join(','))].join('\r\n');
}

test('CSV supports quotes, multiline fields, BOM and rejects malformed records', () => {
  assert.deepEqual(parseCsv('\ufeffA,B\r\n"a,b","say ""hello""\nworld"\r\n'), [
    ['A', 'B'], ['a,b', 'say "hello"\nworld'],
  ]);
  for (const source of ['a,"unfinished', 'a,"quoted"x', 'a,un"quoted']) {
    assert.throws(() => parseCsv(source), /Malformed CSV/);
  }
});

test('imports approved valid responses, preserves text identifiers and draws only those forms', () => {
  const one = form();
  one['Special request'] = 'Please call,\nthen email';
  const two = form('2');
  two['Membership category'] = 'New';
  const imported = importForms(csv([one, two]), config);
  assert.equal(imported.applications.length, 1);
  assert.equal(imported.applications[0].members[0].memberNumber, '0011');
  assert.equal(imported.applications[0].specialRequest, 'Please call,\nthen email');
  assert.deepEqual(imported.intakeReview.map((item) => [item.responseId, item.approved, item.status]), [
    ['1', true, 'valid'], ['2', false, 'valid'],
  ]);
  const result = scheduleSeason(imported);
  assert.equal(result.assignments[0].leader.phone, '416-555-0101');
  assert.equal(result.summary.applications, 1);
});

test('reports invalid unapproved responses and rejects them when approved', () => {
  const one = form();
  const two = form('2');
  two['Choice 1 hours'] = '1';
  const imported = importForms(csv([one, two]), config);
  assert.equal(imported.intakeReview[1].status, 'needs-correction');
  assert.match(imported.intakeReview[1].error, /doubles require two hours/);
  assert.throws(() => importForms(csv([one, two]), { ...config, approvedResponseIds: ['1', '2'] }),
    /Approved response 2 is invalid/);
});

test('enforces singles prime rule and optional choice completeness and order', () => {
  const singles = form();
  singles['Court type'] = 'Singles';
  for (const i of [3, 4]) {
    singles[`Player ${i} name`] = '';
    singles[`Player ${i} membership number`] = '';
  }
  singles['Choice 1 hours'] = '1';
  singles['Choice 2 day'] = 'Saturday';
  singles['Choice 3 hours'] = '1';
  assert.equal(importForms(csv([singles]), config).applications[0].choices.length, 3);
  singles['Choice 3 hours'] = '2';
  assert.throws(() => importForms(csv([singles]), config), /two-hour singles cannot overlap/);
  singles['Choice 3 hours'] = '1';
  singles['Choice 4 day'] = 'Thursday';
  assert.throws(() => importForms(csv([singles]), config), /Choice 4 must include/);
  singles['Choice 4 day'] = '';
  singles['Choice 5 day'] = 'Saturday';
  singles['Choice 5 start'] = '10:00';
  singles['Choice 5 hours'] = '1';
  assert.throws(() => importForms(csv([singles]), config), /cannot be filled before earlier choices/);
});

test('rejects new-member approvals, duplicate groups, unknown approvals and malformed files', () => {
  const one = form();
  const newMember = { ...form('2'), 'Membership category': 'New' };
  assert.throws(() => importForms(csv([one, newMember]), { ...config, approvedResponseIds: ['2'] }), /New members/);
  const duplicate = { ...one, ID: '2' };
  assert.throws(() => importForms(csv([one, duplicate]), { ...config, approvedResponseIds: ['1', '2'] }), /Duplicate group/);
  assert.throws(() => importForms(csv([one]), { ...config, approvedResponseIds: ['999'] }), /missing from the CSV/);
  assert.throws(() => importForms(csv([one]), { ...config, approvedResponseIds: ['1', '1'] }), /unique response ID/);
  assert.throws(() => importForms(csv([one], headers.filter((x) => x !== 'Leader phone')), config), /Missing CSV column/);
  assert.throws(() => importForms(csv([one, one]), config), /duplicate ID/);
  assert.throws(() => importForms(csv([one]), { ...config, blocked: null }), /blocked must be an array/);
});

test('CLI imports to an owner-only file and refuses to overwrite', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'pct-import-test-'));
  try {
    const source = join(directory, 'responses.csv');
    const settings = join(directory, 'config.json');
    const output = join(directory, 'result.json');
    await writeFile(source, csv([form()]));
    await writeFile(settings, JSON.stringify(config));
    const run = () => spawnSync(process.execPath, ['import-cli.js', source, settings, output], { encoding: 'utf8' });
    const first = run();
    assert.equal(first.status, 0, first.stderr);
    assert.equal(JSON.parse(await readFile(output, 'utf8')).applications.length, 1);
    assert.equal((await stat(output)).mode & 0o777, 0o600);
    const second = run();
    assert.equal(second.status, 1);
    assert.match(second.stderr, /EEXIST/);
  } finally {
    await rm(directory, { recursive: true });
  }
});
