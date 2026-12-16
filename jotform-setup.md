# Jotform setup for PCT applications

This guide is for building the form in **your own Jotform account**; it does not
create a form or connect the scheduler to Jotform. Test with fictional data
before collecting applications. Jotform features and limits vary by plan.

## Form information

Title: **Permanent Court Time (PCT) Application**. Add the relevant season.
Before publishing, confirm that season's dates, rules, fees and privacy notice.
The attached form's 2026 main-draw deadline is already past.

Suggested description:

> Submit one application per group. Singles require two members; doubles
> require four. Player 1 is the group leader. Provide three to six distinct
> weekly time choices in priority order, and rank all three locations.
> All players must be fully paid members with no account balance. The main draw
> is for eligible renewing members; new-member and late applications are
> considered afterward if space is available. Submission does not guarantee
> eligibility, a preferred location or a court.
>
> Singles may request one or two hours. Two-hour singles may not overlap
> Monday-Friday 6-10 pm. Doubles must request two hours. North and South close
> at midnight; East closes at 11 pm. All locations open at 7 am.

These are the confirmed requested rules. The scheduler treats a two-hour
weekday singles period from 5-7 pm or 9-11 pm as overlapping the restricted
period. Confirm that interpretation with the club.

## Questions

Use the exact question labels below when possible. All Choice questions are
single-select. `*` means required.

| Label | Field | Answers or instructions |
| --- | --- | --- |
| Court type * | Single choice | `Singles`, `Doubles` |
| Membership category * | Single choice | `Renewing`, `New`; choose New if any player is new |
| Player 1 name * | Short text | Full name; Player 1 is the group leader |
| Player 1 membership number * | Short text | Use text, not numeric validation, to retain leading zeroes |
| Player 2 name * | Short text | Full name |
| Player 2 membership number * | Short text | Retain leading zeroes |
| Player 3 name | Short text | Required for doubles; hidden for singles |
| Player 3 membership number | Short text | Required for doubles; hidden for singles |
| Player 4 name | Short text | Required for doubles; hidden for singles |
| Player 4 membership number | Short text | Required for doubles; hidden for singles |
| Leader phone * | Phone or short text | Player 1's contact number |
| Leader email * | Email | Player 1's email |
| Location order * | Dropdown | Choose one of the six options below |
| Special request | Long text | Staff review only; not a scheduling constraint |
| Declaration * | Required single choice | One option: `I agree` |

Location order options:

```text
North > South > East
North > East > South
South > North > East
South > East > North
East > North > South
East > South > North
```

Add these **18 fields** for preferences. Replace `N` with each number 1-6:

| Exact label pattern | Type | Options |
| --- | --- | --- |
| Choice N day | Dropdown | `Sunday`, `Monday`, `Tuesday`, `Wednesday`, `Thursday`, `Friday`, `Saturday` |
| Choice N start | Dropdown | `07:00`, `08:00`, ... through `23:00` in hourly increments, 24-hour time |
| Choice N hours | Dropdown | `1`, `2` |

Require all three fields for choices 1-3. Leave choices 4-6 optional; explain
that each additional choice needs all three fields and they must be filled
in order without gaps. Explain that 12 pm is `12:00`, 6 pm is `18:00`,
10 pm is `22:00`, and 11 pm is `23:00`. Two-hour choices cannot start after
`22:00`; an 11 pm one-hour choice is possible only at North or South.

For the declaration, display this statement next to the required `I agree`:

> I am the group leader and confirm the application is complete, this is our
> group's only application, and all listed members have joined, paid their
> season membership and have zero account balance. I understand the club will
> try to meet our preferences but cannot guarantee a slot or site. If allocated,
> court costs are due September 30 and an unpaid balance results in cancellation.
> A singles court used for doubles incurs two guest fees, even for members.
> I agree to the club using these details to administer this application.

The supplied sheet also mentions a $30 per court-hour administration fee
split among members, with exceptions for Monday-Friday 7 am and 8 am and any
day at 11 pm. Have the club verify exact fee wording, exceptions, payment dates,
reminders and its privacy notice before adding them to the published form.
An acknowledgement is not proof of membership or payment.

## Conditions and limitations

Use Jotform's conditional logic to show Players 3 and 4 for doubles and hide
them for singles, and require their fields for doubles. Test switching between
the two types to ensure hidden answers do not remain in the submission.
If conditional required fields cannot be configured in your plan, mark the
extra fields clearly and have staff correct omissions before approval.

Use conditions or validation to guide applicants where practical, but do not
assume they catch every duplicate or invalid day/time/duration combination.
The importer **rejects invalid approved applications after submission**.
It enforces three to six distinct choices, filled in order, durations, opening
hours and weekday two-hour singles restrictions. It also checks location
rankings, email, phone and duplicate member numbers. It does not show real
court availability or reserve courts.

If you require every invalid combination to be blocked **before** submission,
the exact Jotform conditions/widgets need to be configured and tested in your
account. The importer remains a second check, not a substitute for that UX.

Suggested completion message: “Your response was received for staff review.
This is not confirmation of eligibility or a court booking. Staff will contact
you if corrections are required.”

Limit form and export access to authorized club staff. Confirm Jotform's
privacy, retention, storage location and account settings before collecting
member data. Do not publish responses or commit them to GitHub. Authentication,
email receipts, account payments, reminder emails and booking integration are
not supplied by this project.

## Export and prepare the main draw

1. Export responses from Jotform to your laptop as **CSV UTF-8, comma-delimited**.
   Alternatively, download the Excel workbook for staff review. Export/save as
   CSV for this importer; it does not read `.xlsx` files or sync automatically.
   Follow Jotform's current UI for downloading exports.
2. The importer expects the labels above as CSV headers and a unique response
   ID column named `ID`. If Jotform exports the ID or field headers differently,
   rename the headers in a **copy** of the CSV to the exact labels above. Keep
   columns for Players 3-4 and choices 4-6 even if empty; extra metadata columns
   are fine. Each response needs a distinct nonempty ID.
3. Keep membership numbers as text, including leading zeroes. If Excel converts
   them to numbers, restore the original values from Jotform. Preserve start
   times as `HH:00` (e.g. `07:00`), not Excel date/time serial numbers.
   Treat submissions as untrusted: spreadsheet programs may interpret
   formula-like text as formulas. Use safe text import settings and avoid
   enabling formulas or macros in submitted data.
4. Staff must verify each group's identity, paid membership, zero balance,
   renewing status, completion time, and one application per group against
   authoritative records. The PDF says both “before June 1” and “by June 1”;
   confirm the exact deadline and Toronto time with the club. The importer
   **does not determine whether an application is late**.
5. Keep real data in `private/` (git-ignored). Create `private/config.json`:

```json
{
  "season": { "start": "2026-10-01", "end": "2027-04-30" },
  "approvedResponseIds": ["1", "7"],
  "blocked": [],
  "seed": "agree-on-a-fair-seed-before-the-draw"
}
```

Replace dates and IDs with the correct season and only staff-reviewed,
on-time, eligible **renewing** group responses. `blocked` should contain
verified unavailable court intervals as documented in the README. An empty
list assumes all courts are otherwise free.

```sh
npm run import-forms -- private/responses.csv private/config.json private/applications.json
npm run schedule -- private/applications.json private/allocations.json
```

The output contains an `intakeReview` entry for every response; only explicitly
approved IDs enter the draw. To get an initial review, use an empty approval
list, inspect the report and use a **new output filename** for the approved
import. Invalid approved responses, missing approved IDs, duplicate IDs and
duplicate approved groups stop the import. New-member approvals are rejected.
Invalid unapproved responses are reported without entering the lottery.
The importer cannot verify membership or whether a response is late: staff
must do so before approving it. New and late responses must be handled
separately after the main draw; that first-come process is not implemented.

Both importer and scheduler refuse to overwrite existing files. Save outputs
securely; imported applications include contact details and special requests.
Special requests are recorded for staff but do not alter allocation. Matching
response IDs let staff find them from results. These files are local planning
artifacts, not live court bookings.
