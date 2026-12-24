# Private training plan

`/plan` is Filippo's own page: what to do today, the block and week he is in, how the plan is going, where it points on race day, and notes from Claude. Only he can open it. Everything on it can be edited, and every total, chart and projection is worked out again from the edited plan on each request.

**This repository is public.** The plan, notes and test results live only in the database. Never commit them, not even as fixtures; `src/lib/plan/mock.ts` is made up.

## Access

The same single-admin session as `/admin` (see [ADMIN.md](ADMIN.md)): `ADMIN_PASSWORD`, a signed httpOnly cookie, `src/proxy.ts` as the first gate and `requireAdmin()` / `isAdmin()` again in the page and in every Server Action. A session in use renews itself, so it only runs out after a week away. The page is `noindex`.

`/plan?demo=1` shows the page with made-up data everywhere except production (`&edit=1` adds the editors; saving is refused without a session).

## Views

`?view=` and `?date=` pick what is open, so every view can be linked to and the back button works.

| View | Shows |
| --- | --- |
| `day` (default) | One day, today unless `date` says otherwise: sessions as toggles, notes, and widgets for the week, the next day, the last briefing and the projected finish |
| `score` | The Filippo Score, explained below: his line against the plan done exactly and the likely one, why they differ, each sport's part, the next seven days, and a log of every point |
| `week` | Seven columns by the hour, or a list. A recorded session sits where Strava says it happened, a planned one at its start time, and one without a time at his usual hour for that sport, dashed and marked `~` |
| `month` | A month of day squares |
| `timeline` | Nov 2 to race day, sideways: blocks, weeks and one lane per sport, at three zooms |
| `blocks` | The plan as nested toggles: block, week, session |
| `stats` | Every chart, his test numbers and the change log |

Above all of them, `SeasonBar` says how far through the training window he is by days (day 154 of 154 is race day). It is not a share of sessions done. It also holds the Filippo Score, which opens its view. The `score` view leaves the bar out.

## Profile and settings

`/plan/settings` holds who he is and what the plan runs on, in one place: profile, body and heart rate, race and goal, gear, food and health, standing notes, tests, connections, light or dark mode (kept in the browser) and sign-out. Each card saves only the fields he changed. The profile lives in `plan_settings` with the rest, so every edit is in the change log, and Claude reads it as `profile` in `get_plan_overview` and edits it with `update_plan_settings`. Anyone holding `MCP_TOKEN` can read it. `SETTINGS` in `edit.ts` lists every setting with its limits. The picture is the public one from `site.ts`. The demo works here too: `/plan/settings?demo=1`.

## Data (`supabase/migrations/0003_training_plan.sql`, `0005_plan_start_time.sql`, `0006_plan_strava_links.sql`)

| Table | Holds |
| --- | --- |
| `training.plan_items` | One planned session: day, order, sport, optional start time, title, details, distance, minutes, intensity, RPE, target; `status` and `actual_*` only when Strava has to be overruled; `strava_picked` and `strava_removed` only when he changed its links |
| `training.plan_weeks` | Focus, recovery flag and notes for weeks 1 to 22 |
| `training.plan_blocks` | Blocks as week ranges |
| `training.plan_notes` | Briefings, notes and how sessions felt, by day |
| `training.plan_benchmarks` | Test results (FTP, 5K, swim per 100 m); projections start from the newest of each |
| `training.plan_settings` | Time zone, weight, goal, threshold heart rates, standing notes and his profile, one row each |
| `training.plan_changes` | Every edit, before and after, written by a trigger |

Row Level Security is on with no policies and no grants to `anon` or `authenticated`, so only server code with the service role can read or write. Rows are never deleted, only marked (`deleted_at`), which is what makes Undo work. `version` goes up on every write; an edit made from an old version is refused instead of overwriting a newer one. Writes with `updated_via = 'import'` are not logged.

## Code

- `src/lib/plan/metrics.ts`: all the maths, pure. Totals come from Strava; a session is done when an activity is linked to it. Lifts are shown but never count as training hours. Fitness, shown as the Filippo Score, is a 42-day average of an estimated load. The projected race is explained below.
- `src/lib/plan/score.ts`: the Filippo Score taken apart, explained below. The page is `src/components/plan/score/`.
- `src/lib/plan/links.ts`: which Strava activities belong to which session, explained below.
- `src/lib/plan/edit.ts`: rules for an edit, shared by the form, the actions and the MCP tools. A new distance scales the time, and a ride's new time scales its distance. `scaleEasy` makes weeks or a block lighter or bigger: easy runs and rides only, from tomorrow on.
- `src/lib/plan/store.ts`: reads and writes, undo of one change or of a batch made together.
- `src/app/plan/**`, `src/components/plan/**`: the page, its Server Actions, editors and charts. `app/PlanApp` holds the views and applies a dragged session at once, before the save returns; `app/PeekPanel` is the session opened beside a calendar. Charts, tests and changes are rendered on the server and passed in. `PlanEffect` says what each edit did to the hours and the projected finish. The raised and pressed look is `plan.css`, scoped under `.neo`.
- `src/lib/plan/schedule.ts`: where a session sits in its day, his usual hours, and progress through the window.
- `src/lib/mcp/plan-tools.ts`: the same store for Claude (see [MCP.md](MCP.md)).

Planned times use 5:00/km for runs, 28 km/h for rides, and 3:06 per 100 m for swims with their rests.

## Strava links

Each session shows the Strava activities behind it, and he can change, add or unlink them there. Links live in the plan only; nothing is ever written to Strava.

- **By itself:** a day's sessions and activities of one sport pair up in order. Activities left over join the last session (a ride recorded in two parts), and sessions left over share the last activity (a lift and band work in one gym visit). Skipped sessions match nothing.
- **Picked by him:** when `strava_picked` holds anything, those are the session's links, whatever their day or sport. A session of another day no longer gets an activity picked here.
- **Taken off by him:** ids in `strava_removed` never match that session again. Something recorded later still can.
- "Match automatically again" empties both.

Links decide whether a session is done. Weekly hours, distances and the projection count every activity on the day and in the sport Strava has it, linked or not, because the training happened either way.

## Filippo Score

His estimated fitness: a session adds its load / 42 points, and 1/42 of the score leaks away each night. Load is hours times an intensity, from heart rate for what he did and from the plan's intensity for what is planned. Lifting does not count.

- **Four lines:** what he did, the plan done exactly since day 1 (skipped sessions included), likely (his share of each sport over the last four weeks, from today on), and every session from here.
- **Fair comparison:** doing the plan exactly must earn exactly the plan's points. So swims count by distance at the planned pace, because planned swim time holds the rests and Strava's does not, and swims and anything without a heart rate take the intensity planned that day.
- **Why they differ:** the score is a plain sum of what is left of each session, so the gap splits without a remainder into sessions, and each session into length and intensity. A miss fades with the same 1/42 a night.
- **Today** counts only what is already done, for him and for the plan, and its leak comes at night. So a morning never reads as behind.
- **Sessions done on another day** cost points on their own day and give them back on the day they were done, both under "Moved to another day".
- The plan is the one written now. A session edited, moved or removed afterwards changes the plan's line in the past too.

## Projected finish

Each week gets two finishes. **Likely** assumes he keeps doing the share of each sport's plan he did in the last four weeks, in the usual wind. **Stretch** is every session done and a calm day. Both start from the newest test of each kind, so a test result moves them more than anything else.

| Piece | What it does | Where it comes from |
|---|---|---|
| Speed gained (`GAIN_EXPONENT`) | A four-month build adds roughly 7-10% to FTP, 3-4% to run speed and 4-6% to swim speed | FTP: [TrainerRoad's medians](https://www.trainerroad.com/blog/how-much-faster-could-you-be-next-year-real-ftp-improvement-data-by-days-age-and-gender/) at 120 days. Run: [3.6-5% over 10 km in 10 weeks](https://www.researchgate.net/publication/237096628_Does_Polarized_Training_Improve_Performance_in_Recreational_Runners), taken cautiously. Swim: a judgement, no good study found |
| Endurance (`LONG`) | Slower splits until the last eight weeks hold a 1,900 m swim, a 150 min ride and an 18 km run | A judgement |
| Swim (`swimFade`) | 9% slower than pool pace | [5-10% slower in open water](https://sportcoaching.com.au/mastering-the-70-3-swim-distance/), less [a wetsuit's 4-6%](https://www.triathlete.com/gear/swim/how-much-faster-does-a-wetsuit-make-you-swim?scope=anon), plus swimming it in one go when the test is short repeats |
| Bike (`bikeShare`, `cda`, `wind`) | 78% of FTP, CdA 0.30 with clip-on aero bars and 0.35 before the `aero_bars_from` setting, 3 m/s of wind on an out-and-back | [Exposed courses at or under 78%](https://www.bestbikesplit.com/blog/pacing-70-3-bike-leg-intensity-factor-tss), [age-group CdA 0.25-0.30 on aero bars, 0.30-0.35 on drops](https://www.bestbikesplit.com/cda-aerodynamic-drag-coefficient-cycling), [clip-ons measured 17 W faster than tucked hoods and about 57 W faster than relaxed ones at 40 km/h](https://aero-coach.co.uk/clip-on-aerobars), taken cautiously, [past racers on the wind](https://forum.slowtwitch.com/t/best-texas-70-3-galveston-advice/1286227) |
| Run (`runOffBike`) | 11% slower than an open half marathon predicted from the 5K | [Triathletes' own numbers](https://forum.slowtwitch.com/t/70-3-run-pace-x-open-marathon-pace/784694), 4-11%, and the heat. The 5K to half step is [Riegel's, which holds up to the half](https://pmc.ncbi.nlm.nih.gov/articles/PMC5000509) |
| Transitions | 7 min | [Median of about 10 min](https://www.mdpi.com/2413-4155/8/9/265) over all 70.3 finishers, less for a faster one |
| Range | 3-4% faster to 4-6% slower | A judgement: bad days cost more than good days give |
