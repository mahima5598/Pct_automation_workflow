import { scheduleSeason, validateApplication } from './scheduler.js';

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function check(condition, message) {
  if (!condition) throw new Error(message);
}

export function parseCsv(source) {
  check(typeof source === 'string', 'CSV must be text');
  const input = source.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let closed = false;
  for (let index = 0; index < input.length; index++) {
    const character = input[index];
    if (quoted) {
      if (character === '"') {
        if (input[index + 1] === '"') {
          field += '"';
          index++;
        } else {
          quoted = false;
          closed = true;
        }
      } else field += character;
    } else if (character === ',' || character === '\n' || character === '\r') {
      row.push(field);
      field = '';
      closed = false;
      if (character !== ',') {
        rows.push(row);
        row = [];
        if (character === '\r' && input[index + 1] === '\n') index++;
      }
    } else {
      check(!closed, 'Malformed CSV: characters after closing quote');
      if (character === '"') {
        check(field === '', 'Malformed CSV: quote inside unquoted field');
        quoted = true;
      } else field += character;
    }
  }
  check(!quoted, 'Malformed CSV: unterminated quoted field');
  if (field !== '' || row.length || closed) rows.push([...row, field]);
  return rows;
}

export function importForms(source, config) {
  check(config && typeof config === 'object', 'Import configuration is required');
  check(Array.isArray(config.approvedResponseIds) &&
    config.approvedResponseIds.every((id) => typeof id === 'string' && id.trim() !== '') &&
    new Set(config.approvedResponseIds).size === config.approvedResponseIds.length,
  'approvedResponseIds must be an explicit list of unique response ID strings reviewed by staff');
  const [headers, ...rows] = parseCsv(source);
  check(headers && headers.length > 1, 'CSV must have a comma-separated header row');
  check(new Set(headers).size === headers.length, 'CSV has duplicate column names');
  const required = [
    'ID', 'Court type', 'Membership category',
    'Player 1 name', 'Player 1 membership number', 'Player 2 name', 'Player 2 membership number',
    'Player 3 name', 'Player 3 membership number', 'Player 4 name', 'Player 4 membership number',
    'Leader phone', 'Leader email', 'Location order', 'Declaration', 'Special request',
    ...Array.from({ length: 6 }, (_, index) =>
      ['day', 'start', 'hours'].map((field) => `Choice ${index + 1} ${field}`)).flat(),
  ];
  for (const column of required) check(headers.includes(column), `Missing CSV column: ${column}`);
  const seenIds = new Set();
  const seenGroups = new Set();
  const approved = new Set(config.approvedResponseIds);
  const applications = [];
  const review = [];
  for (const [index, cells] of rows.entries()) {
    if (cells.length === 1 && cells[0] === '') continue;
    check(cells.length === headers.length, `CSV row ${index + 2} has the wrong number of columns`);
    const record = Object.fromEntries(headers.map((header, cellIndex) => [header, cells[cellIndex].trim()]));
    const id = record.ID;
    check(id !== '' && !seenIds.has(id), `CSV row ${index + 2} has an empty or duplicate ID`);
    seenIds.add(id);
    let application;
    let error;
    try {
      const type = record['Court type'];
      check(['Singles', 'Doubles'].includes(type), 'Court type must be Singles or Doubles');
      check(['Renewing', 'New'].includes(record['Membership category']), 'Membership category must be Renewing or New');
      check(record.Declaration === 'I agree', 'Declaration must be I agree');
      check(/^(?=.*\d)[+\d ().-]{7,30}$/.test(record['Leader phone']) &&
        record['Leader phone'].replace(/\D/g, '').length >= 7, 'Leader phone is required and must contain at least seven digits');
      const count = type === 'Singles' ? 2 : 4;
      if (type === 'Singles') {
        check(!record['Player 3 name'] && !record['Player 3 membership number'] &&
          !record['Player 4 name'] && !record['Player 4 membership number'],
        'Singles must contain exactly two players; remove leftover doubles details');
      }
      const members = Array.from({ length: count }, (_, memberIndex) => ({
        name: record[`Player ${memberIndex + 1} name`],
        memberNumber: record[`Player ${memberIndex + 1} membership number`],
      }));
      const choices = [];
      let missingEarlierChoice = false;
      for (let priority = 1; priority <= 6; priority++) {
        const prefix = `Choice ${priority}`;
        const day = record[`${prefix} day`];
        const start = record[`${prefix} start`];
        const duration = record[`${prefix} hours`];
        const hasAnswer = day !== '' || start !== '' || duration !== '';
        check(priority > 3 || hasAnswer, `Choice ${priority} is required`);
        if (!hasAnswer) {
          missingEarlierChoice = true;
          continue;
        }
        check(!missingEarlierChoice, `Choice ${priority} cannot be filled before earlier choices`);
        check(day !== '' && start !== '' && duration !== '', `Choice ${priority} must include day, start and hours`);
        check(['1', '2'].includes(duration), `Choice ${priority} hours must be 1 or 2`);
        choices.push({ day: days.indexOf(day), start, hours: Number(duration) });
      }
      const locationPreferences = record['Location order'].split(' > ').map((value) => value.toLowerCase());
      application = {
        id, members, choices, locationPreferences,
        leaderEmail: record['Leader email'],
        leaderPhone: record['Leader phone'],
        membershipCategory: record['Membership category'],
        specialRequest: record['Special request'],
      };
      validateApplication(application, index);
      if (approved.has(id)) {
        check(application.membershipCategory === 'Renewing', 'New members cannot enter the main draw');
        const groupKey = JSON.stringify(members.map((member) => member.memberNumber).sort());
        check(!seenGroups.has(groupKey), 'Duplicate group in approved applications: only one application per group');
        seenGroups.add(groupKey);
      }
    } catch (failure) {
      error = failure.message;
    }
    check(!approved.has(id) || !error, `Approved response ${id} is invalid: ${error}`);
    if (approved.has(id)) applications.push(application);
    review.push({ responseId: id, approved: approved.has(id), status: error ? 'needs-correction' : 'valid',
      ...(error ? { error } : {}) });
  }
  for (const id of approved) check(seenIds.has(id), `Approved response ID ${id} is missing from the CSV`);
  const result = { season: config.season, applications,
    ...(config.blocked === undefined ? {} : { blocked: config.blocked }),
    ...(config.seed === undefined ? {} : { seed: config.seed }) };
  // Validate season and inventory without conducting the real lottery.
  scheduleSeason({ ...result, applications: [] });
  return { ...result, intakeReview: review };
}
