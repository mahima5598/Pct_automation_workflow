import { createHash, randomInt } from 'node:crypto';

export const locations = [
  { id: 'north', firstCourt: 1, courtCount: 4, open: 7, close: 24 },
  { id: 'south', firstCourt: 5, courtCount: 6, open: 7, close: 24 },
  { id: 'east', firstCourt: 11, courtCount: 4, open: 7, close: 23 },
];

export const courts = locations.flatMap((location) =>
  Array.from({ length: location.courtCount }, (_, index) => ({
    id: `${location.id}-court-${location.firstCourt + index}`,
    number: location.firstCourt + index,
    locationId: location.id,
  })));

export function weeklyCapacity() {
  const byLocation = locations.map((location) => ({
    locationId: location.id,
    courtHours: location.courtCount * (location.close - location.open) * 7,
    twoHourSessions: location.courtCount * Math.floor((location.close - location.open) / 2) * 7,
  }));
  return {
    byLocation,
    courtHours: byLocation.reduce((total, location) => total + location.courtHours, 0),
    twoHourSessions: byLocation.reduce((total, location) => total + location.twoHourSessions, 0),
  };
}

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

function text(value, label) {
  requireValue(typeof value === 'string' && value.trim().length > 0 && value === value.trim(),
    `${label} must be a nonempty string without surrounding whitespace`);
}

function dateValue(value, label) {
  requireValue(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value),
    `${label} must be YYYY-MM-DD`);
  const date = new Date(`${value}T00:00:00Z`);
  requireValue(Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value,
    `${label} must be a real calendar date`);
  return date;
}

function timeValue(value, label) {
  requireValue(typeof value === 'string' && /^(?:[01]\d|2[0-3]):00$/.test(value),
    `${label} must be an hourly time such as 07:00 or 18:00`);
  return Number(value.slice(0, 2));
}

export function validateApplication(application, index) {
  const label = `applications[${index}]`;
  requireValue(application && typeof application === 'object', `${label} must be an object`);
  text(application.id, `${label}.id`);
  requireValue(Array.isArray(application.members) && [2, 4].includes(application.members.length),
    `${label} must contain two singles members or four doubles members`);
  for (const member of application.members) {
    requireValue(member && typeof member === 'object', `${label} member must be an object`);
    text(member.name, `${label} member name`);
    text(member.memberNumber, `${label} member number`);
  }
  requireValue(new Set(application.members.map((member) => member.memberNumber)).size === application.members.length,
    `${label} has duplicate members`);
  const leaderNumber = application.leaderMemberNumber === undefined
    ? application.members[0].memberNumber : application.leaderMemberNumber;
  const leader = application.members.find((member) => member.memberNumber === leaderNumber);
  requireValue(leader, `${label} leader must belong to the group`);
  text(application.leaderEmail, `${label}.leaderEmail`);
  requireValue(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(application.leaderEmail), `${label} has an invalid leader email`);
  if (application.leaderPhone !== undefined) text(application.leaderPhone, `${label}.leaderPhone`);
  requireValue(Array.isArray(application.locationPreferences) &&
    application.locationPreferences.length === locations.length &&
    new Set(application.locationPreferences).size === locations.length &&
    application.locationPreferences.every((id) => locations.some((location) => location.id === id)),
  `${label} must rank north, south and east exactly once`);
  requireValue(Array.isArray(application.choices) &&
    application.choices.length >= 3 && application.choices.length <= 6,
  `${label} must have three to six choices in priority order`);
  const choices = application.choices.map((choice, choiceIndex) => {
    const choiceLabel = `${label}.choices[${choiceIndex}]`;
    requireValue(choice && typeof choice === 'object', `${choiceLabel} must be an object`);
    requireValue(Number.isInteger(choice.day) && choice.day >= 0 && choice.day <= 6,
      `${choiceLabel}.day must be 0 (Sunday) through 6 (Saturday)`);
    const start = timeValue(choice.start, `${choiceLabel}.start`);
    requireValue([1, 2].includes(choice.hours), `${choiceLabel}.hours must be 1 or 2`);
    requireValue(application.members.length === 2 || choice.hours === 2,
      `${choiceLabel}: doubles require two hours`);
    const end = start + choice.hours;
    requireValue(start >= 7 && end <= 24, `${choiceLabel} is outside club hours`);
    const weekday = choice.day >= 1 && choice.day <= 5;
    requireValue(application.members.length === 4 || choice.hours === 1 ||
      !weekday || !(start < 22 && end > 18),
    `${choiceLabel}: two-hour singles cannot overlap weekday 18:00-22:00`);
    return { ...choice, startHour: start, endHour: end };
  });
  requireValue(new Set(choices.map((choice) => `${choice.day}/${choice.start}/${choice.hours}`)).size === choices.length,
    `${label} choices must be distinct`);
  return {
    ...application,
    choices,
    leader: {
      name: leader.name, memberNumber: leader.memberNumber, email: application.leaderEmail,
      ...(application.leaderPhone === undefined ? {} : { phone: application.leaderPhone }),
    },
  };
}

function lottery(applications, seed) {
  const shuffled = [...applications];
  let counter = 0;
  function draw(bound) {
    if (seed === undefined) return randomInt(bound);
    const limit = 2 ** 32 - (2 ** 32 % bound);
    let value;
    do {
      value = createHash('sha256').update(JSON.stringify([seed, counter++])).digest().readUInt32BE(0);
    } while (value >= limit);
    return value % bound;
  }
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = draw(index + 1);
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

function mask(start, end) {
  return ((1 << (end - start)) - 1) << start;
}

function addMask(map, key, value) {
  map.set(key, (map.get(key) ?? 0) | value);
}

export function scheduleSeason(input) {
  requireValue(input && typeof input === 'object', 'Input must be an object');
  requireValue(input.season && typeof input.season === 'object', 'season is required');
  const firstDate = dateValue(input.season.start, 'season.start');
  const lastDate = dateValue(input.season.end, 'season.end');
  requireValue(input.season.start <= input.season.end, 'season.start must not follow season.end');
  requireValue(Array.isArray(input.applications), 'applications must be an array');
  if (input.seed !== undefined) text(input.seed, 'seed');
  const applications = input.applications.map(validateApplication);
  requireValue(new Set(applications.map((application) => application.id)).size === applications.length,
    'Application IDs must be unique');
  const blocked = input.blocked === undefined ? [] : input.blocked;
  requireValue(Array.isArray(blocked), 'blocked must be an array');
  const courtOccupancy = new Map();
  const memberOccupancy = new Map();
  for (const [index, block] of blocked.entries()) {
    requireValue(block && typeof block === 'object', `blocked[${index}] must be an object`);
    const court = courts.find((item) => item.id === block.courtId);
    requireValue(court, `blocked[${index}] has an unknown court`);
    const date = dateValue(block.date, `blocked[${index}].date`);
    const start = timeValue(block.start, `blocked[${index}].start`);
    const end = block.end === '24:00' ? 24 : timeValue(block.end, `blocked[${index}].end`);
    const location = locations.find((item) => item.id === court.locationId);
    requireValue(start >= location.open && end <= location.close && start < end,
      `blocked[${index}] is outside court hours or has an invalid interval`);
    if (block.date >= input.season.start && block.date <= input.season.end) {
      // One unavailable occurrence rules out a fixed, full-season reservation.
      addMask(courtOccupancy, `${court.id}/${date.getUTCDay()}`, mask(start, end));
    }
  }
  const datesByDay = Array.from({ length: 7 }, () => []);
  for (const date = new Date(firstDate); date <= lastDate;
    date.setUTCDate(date.getUTCDate() + 1)) {
    datesByDay[date.getUTCDay()].push(date.toISOString().slice(0, 10));
  }
  const ordered = lottery(applications, input.seed);
  const assignments = [];
  const waitlist = [];
  for (const [index, application] of ordered.entries()) {
    const attempts = [];
    let assigned = false;
    for (const [choiceIndex, choice] of application.choices.entries()) {
      const occupiedHours = mask(choice.startHour, choice.endHour);
      const dates = datesByDay[choice.day];
      const memberKeys = application.members.map((member) => `${member.memberNumber}/${choice.day}`);
      let reason = 'No court available for every occurrence';
      if (dates.length === 0) {
        reason = 'Requested weekday does not occur in this season';
      } else if (memberKeys.some((key) => ((memberOccupancy.get(key) ?? 0) & occupiedHours) !== 0)) {
        reason = 'A member already has an overlapping assignment';
      } else {
        for (const locationId of application.locationPreferences) {
          const location = locations.find((item) => item.id === locationId);
          if (choice.endHour > location.close) continue;
          const court = courts.find((item) => item.locationId === locationId &&
            ((courtOccupancy.get(`${item.id}/${choice.day}`) ?? 0) & occupiedHours) === 0);
          if (!court) continue;
          addMask(courtOccupancy, `${court.id}/${choice.day}`, occupiedHours);
          for (const key of memberKeys) addMask(memberOccupancy, key, occupiedHours);
          assignments.push({
            applicationId: application.id,
            lotteryPosition: index + 1,
            choicePriority: choiceIndex + 1,
            locationPriority: application.locationPreferences.indexOf(locationId) + 1,
            courtId: court.id,
            locationId,
            day: choice.day,
            start: choice.start,
            end: `${String(choice.endHour).padStart(2, '0')}:00`,
            hours: choice.hours,
            dates,
            leader: application.leader,
            attempts,
          });
          assigned = true;
          break;
        }
      }
      if (assigned) break;
      attempts.push({ choicePriority: choiceIndex + 1, reason });
    }
    if (!assigned) waitlist.push({
      applicationId: application.id,
      lotteryPosition: index + 1,
      leader: application.leader,
      reason: 'None of the requested choices is available for the full season',
      attempts,
    });
  }
  return {
    status: 'planning-only',
    timeZone: 'America/Toronto',
    season: { start: input.season.start, end: input.season.end },
    seed: input.seed ?? null,
    lotteryOrder: ordered.map((application) => application.id),
    capacity: weeklyCapacity(),
    summary: { applications: applications.length, assigned: assignments.length, waitlisted: waitlist.length },
    assignments,
    waitlist,
  };
}
