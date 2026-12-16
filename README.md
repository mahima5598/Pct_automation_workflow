# PCT seasonal court lottery

A dependency-free Node.js 22+ scheduling algorithm. It creates a **plan**, not
live court bookings. A [Jotform setup guide](jotform-setup.md) and CSV importer
support application intake. Membership verification, email delivery and
Chelsea integration are not implemented.

## Rules and lottery

Each application has two members (singles) or four members (doubles), three to six
distinct choices ranked by priority, and all three locations ranked by
preference. Each choice specifies weekday, start time and duration.
Player one is the default leader; another group member can be selected.

Singles can request one or two hours, but **two-hour singles cannot overlap
Monday-Friday 6-10 pm**. One-hour weekday prime-time singles and two-hour
weekend prime-time singles are allowed.
Doubles must request two hours and may play during 6-10 pm. Sessions start
on whole hours and must finish before the chosen location closes.

1. Shuffle all applications once using Fisher-Yates and unbiased random draws.
2. In lottery order, try an application's first choice, checking locations in
   preference order and courts in court-number order. Both hours of a two-hour
   session must be on the same court.
3. If unavailable, try that application's next choice, through choice six,
   **before moving to the next application**.
4. Reserve one fixed weekday, time and court for every occurrence in the
   inclusive season dates. Prevent overlapping court and member assignments.
5. Waitlist applications with no feasible choice, retaining lottery position
   and the reason each choice failed. Never silently change requested times.

The algorithm accepts any number of forms; 1,600 members and approximately 250
forms are planning context, not hard limits. It does not guarantee that everyone
gets a slot: demand may exceed capacity or concentrate on the same choices.
This is a random-order priority lottery, not a maximum-placement optimizer.
It gives each application one lottery entry, not each member. Members may appear
on different applications but cannot receive simultaneous assignments; a
one-application-per-member policy would need to be agreed separately.

## Court capacity

Court numbering/counts follow `data.js` in
[nota-court-availability](https://github.com/mahima5598/nota-court-availability).
That project uses **illustrative availability**, not live club inventory.
The hours below are the confirmed requirements for this planner, not that
project's demo opening hours.

| Location | Courts | Daily hours | Weekly court-hours | Maximum two-hour sessions/week |
| --- | --- | --- | ---: | ---: |
| North | 1-4 (4) | 7 am-midnight (17) | 476 | 224 |
| South | 5-10 (6) | 7 am-midnight (17) | 714 | 336 |
| East | 11-14 (4) | 7 am-11 pm (16) | 448 | 224 |
| Total | 14 | | **1,638** | **784** |

Two-hour capacity uses `floor(daily hours / 2) × courts × 7`, not
`weekly court-hours / 2`: North/South have an unused one-hour remainder per
court/day when allocating only doubles. One-hour singles can use all open
hours; two-hour singles are restricted during weekday prime time. Capacities are theoretical,
before closures, coaching, maintenance, existing reservations or preference
constraints. No fixed October-April dates are assumed; supply actual dates.

## Run

```sh
npm test
npm run schedule -- example.json /tmp/pct-example-result.json
```

For real forms, keep input and output inside the git-ignored `private/`
directory, outside publicly served directories. Results contain leader contact
details and must not be committed or published. Output files are owner-only
and must not already exist, protecting previous lottery results from overwrite.
The example contains fictional data only.

## Input

See `example.json` for a complete doubles form. For singles, provide two members
and three to six legal one- or two-hour choices. The JSON object contains:

- `season`: inclusive `start` and `end` dates as `YYYY-MM-DD`.
- `applications`: array of forms, including `id`, `members` (each with `name`
  and `memberNumber` as strings, preserving leading zeroes), `leaderEmail`,
  optional `leaderMemberNumber`, `locationPreferences` and `choices`.
- `choices`: three to six distinct `{ day, start, hours }` objects in priority
  order; day is `0` Sunday through `6` Saturday, start is `HH:00` in 24-hour
  time, and hours is `1` or `2`.
- `blocked`: optional date-specific unavailable intervals
  `{ courtId, date, start, end }`. Expand recurring existing bookings into dated
  blocks. Block times use whole hours; round partial-hour unavailability
  outward before importing. `24:00` is accepted only as an end time.
- `seed`: optional nonempty string for a reproducible lottery. Without it,
  draws use Node's cryptographic random generator. Save the original input
  and result securely; the result records lottery order and supplied seed.

Invalid forms fail the entire run explicitly; correct them before conducting
the lottery. Dates use Toronto local calendar days and times remain Toronto
wall-clock times across daylight-saving changes. Blocks outside the season
are validated but ignored. A block on even one seasonal occurrence prevents
that fixed court/time assignment for the **entire season**; rescheduling
exceptions are not supported. An omitted/empty block list assumes all courts
are otherwise free, so import verified club inventory before using the plan.

For an auditable lottery, agree on a seed-generation procedure before forms
close and run once after the deadline; do not select or reroll seeds to favor
particular applications. Changing the input list or its order also changes
seeded results.

## Output and integration

`scheduleSeason(input)` in `scheduler.js` returns `lotteryOrder`, theoretical
`capacity`, `summary`, `assignments` and `waitlist`. Each assignment includes
choice/location priority, court ID, local day/time, all occurrence dates,
leader contact and failed earlier choices. The summary accounts for every form.
Every result is marked `planning-only`; there is no fallback to fictional
"live" availability and no booking confirmation.

The CSV importer maps staff-approved submissions to this schema; staff must
verify member numbers, account balances and main-draw deadlines. Before real bookings, fetch authoritative
court inventory server-side, import unavailable intervals, and recheck and
reserve all occurrences transactionally through the booking system. Do not
reuse the non-member demo's advance-booking windows for seasonal PCT allocations.