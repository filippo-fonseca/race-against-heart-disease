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
| `week` | Seven columns by the hour, or a list. A recorded session sits where Strava says it happened, a planned one at its start time, and one without a time at his usual hour for that sport, dashed and marked `~` |
| `month` | A month of day squares |
| `timeline` | Nov 2 to race day, sideways: blocks, weeks and one lane per sport, at three zooms |
| `blocks` | The plan as nested toggles: block, week, session |
| `stats` | Every chart, his test numbers and the change log |

Above all of them, `SeasonBar` says how far through the training window he is by days (day 154 of 154 is race day). It is not a share of sessions done.

## Data (`supabase/migrations/0003_training_plan.sql`, `0005_plan_start_time.sql`)

| Table | Holds |
| --- | --- |
| `training.plan_items` | One planned session: day, order, sport, optional start time, title, details, distance, minutes, intensity, RPE, target; `status` and `actual_*` only when Strava has to be overruled |
| `training.plan_weeks` | Focus, recovery flag and notes for weeks 1 to 22 |
| `training.plan_blocks` | Blocks as week ranges |
| `training.plan_notes` | Briefings, notes and how sessions felt, by day |
| `training.plan_benchmarks` | Test results (FTP, 5K, swim per 100 m); projections start from the newest of each |
| `training.plan_settings` | Time zone, weight, goal, threshold heart rates, standing notes |
| `training.plan_changes` | Every edit, before and after, written by a trigger |

Row Level Security is on with no policies and no grants to `anon` or `authenticated`, so only server code with the service role can read or write. Rows are never deleted, only marked (`deleted_at`), which is what makes Undo work. `version` goes up on every write; an edit made from an old version is refused instead of overwriting a newer one. Writes with `updated_via = 'import'` are not logged.

## Code

- `src/lib/plan/metrics.ts`: all the maths, pure. Done comes from Strava. Lifts are shown but never count as training hours. Fitness is a 42-day average of an estimated load. The projected race starts from his tests and moves with fitness; its assumptions are constants in `RACE`.
- `src/lib/plan/edit.ts`: rules for an edit, shared by the form, the actions and the MCP tools. A new distance scales the time, and a ride's new time scales its distance. `scaleEasy` makes weeks or a block lighter or bigger: easy runs and rides only, from tomorrow on.
- `src/lib/plan/store.ts`: reads and writes, undo of one change or of a batch made together.
- `src/app/plan/**`, `src/components/plan/**`: the page, its Server Actions, editors and charts. `app/PlanApp` holds the views and applies a dragged session at once, before the save returns; `app/PeekPanel` is the session opened beside a calendar. Charts, tests and changes are rendered on the server and passed in. `PlanEffect` says what each edit did to the hours and the projected finish. The raised and pressed look is `plan.css`, scoped under `.neo`.
- `src/lib/plan/schedule.ts`: where a session sits in its day, his usual hours, and progress through the window.
- `src/lib/mcp/plan-tools.ts`: the same store for Claude (see [MCP.md](MCP.md)).

Planned times use 5:00/km for runs, 28 km/h for rides, and 3:06 per 100 m for swims with their rests.
