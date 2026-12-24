import { ENDURANCE, analyse, benchmarkAt, itemState, shareDone, type Analysis, type RaceEstimate } from "../plan/metrics";
import { describeChange, fmtDistance, fmtPlanDay, fmtRaceTime } from "../plan/describe";
import { REASON, describeEntry, gapWords, scoreReport, type ScoreReport } from "../plan/score";
import { PlanInputError, ageOn, type ItemPatch } from "../plan/edit";
import {
  addBenchmark,
  addItem,
  addNote,
  listChanges,
  loadPlan,
  removeRow,
  scaleWeeks,
  updateBlock,
  updateItem,
  updateSettings,
  updateWeek,
  type Actor,
} from "../plan/store";
import { linkedByHand, type LinkEdit } from "../plan/links";
import { recorded, toClock, type Recorded } from "../plan/schedule";
import type { BenchmarkKind, Intensity, NoteKind, Plan, PlanItem, PlanSettings } from "../plan/types";
import { RACE_DAY, TRAINING_START, TRAINING_WEEKS, addDays, dayNumber, daysToRace, eachDay, todayISO, weekNumber, weekStartFor } from "../training/dates";
import { listActivities } from "../training/queries";
import type { Activity, SportBucket } from "../training/types";
import { McpToolError, validateRange } from "./validate";

/**
 * MCP side of the private training plan: the same store and the same maths as
 * /plan, so an edit made here shows there and the other way round. Every
 * write is logged with who made it (docs/PLAN.md).
 */

const actor = (by?: string | null): Actor => ({ by: by?.trim() || "Claude", via: "mcp" });

/** A refused edit is something the caller can fix, not an internal error. */
export function planTool<A>(fn: (args: A) => Promise<unknown>) {
  return async (args: A): Promise<unknown> => {
    try {
      return await fn(args);
    } catch (err) {
      if (err instanceof PlanInputError) throw new McpToolError(err.message);
      throw err;
    }
  };
}

/** The plan, what it adds up to, and the Strava activities behind it. */
async function load(): Promise<{ plan: Plan; activities: Activity[]; a: Analysis; acts: Recorded[] }> {
  const [plan, activities] = await Promise.all([loadPlan(), listActivities({ from: TRAINING_START, to: RACE_DAY })]);
  return { plan, activities, a: analyse(plan, activities, todayISO(plan.settings.timeZone)), acts: recorded(activities) };
}

const round = (n: number, digits = 0) => Number(n.toFixed(digits));
const hours = (min: number) => round(min / 60, 2);

const actOut = (x: Recorded) => ({
  id: x.id,
  name: x.name,
  sport: x.sport,
  date: x.date,
  start_time: toClock(x.start),
  minutes: round(x.min),
  distance_m: round(x.m),
  url: `https://www.strava.com/activities/${x.id}`,
});

/** The session as written, without what became of it. */
function plannedOut(it: PlanItem) {
  return {
    id: it.id,
    sport: it.sport,
    title: it.title,
    details: it.details,
    distance: it.distanceM ? fmtDistance(it.sport, it.distanceM) : null,
    distance_m: it.distanceM,
    minutes: it.minutes,
    start_time: it.startTime,
    intensity: it.intensity,
    rpe: it.rpe,
    target: it.target,
    overrides: it.status || it.actualDistanceM || it.actualMinutes ? { status: it.status, actual_distance_m: it.actualDistanceM, actual_minutes: it.actualMinutes } : null,
    version: it.version,
  };
}

function sessionOut(it: PlanItem, a: Analysis, acts: Recorded[]) {
  const ids = a.links.get(it.id) ?? [];
  return {
    ...plannedOut(it),
    state: itemState(it, a.links, a.today),
    strava: { matched: linkedByHand(it) ? "by hand" : "automatically", activities: acts.filter((x) => ids.includes(x.id)).map(actOut) },
  };
}

function weekOut(plan: Plan, a: Analysis, week: number) {
  const s = a.weeks[week - 1];
  const meta = plan.weeks.find((w) => w.week === week);
  const block = plan.blocks.find((b) => week >= b.startWeek && week <= b.endWeek);
  return {
    week,
    dates: `${fmtPlanDay(s.weekStart)} to ${fmtPlanDay(addDays(s.weekStart, 6))}`,
    block: block?.name ?? null,
    focus: meta?.focus ?? null,
    recovery: meta?.recovery ?? false,
    notes: meta?.notes ?? null,
    planned: { endurance_hours: hours(s.plannedMin), swim_m: s.planned.swim.m, bike_min: s.planned.bike.min, run_km: round(s.planned.run.m / 1000, 1), lift_days: s.planned.strength.count },
    done: { endurance_hours: hours(s.doneMin), swim_m: round(s.done.swim.m), bike_min: round(s.done.bike.min), run_km: round(s.done.run.m / 1000, 1), lift_days: s.done.strength.count },
  };
}

function daysOut(plan: Plan, a: Analysis, acts: Recorded[], from: string, to: string) {
  const linked = new Set([...a.links.values()].flat());
  return eachDay(from, to).map((date) => ({
    date,
    day: fmtPlanDay(date),
    week: weekNumber(date),
    sessions: plan.items
      .filter((i) => i.date === date)
      .sort((x, y) => x.position - y.position)
      .map((i) => sessionOut(i, a, acts)),
    unlinked_activities: acts.filter((x) => x.date === date && !linked.has(x.id)).map(actOut),
    done: Object.fromEntries(
      (["swim", "bike", "run", "strength"] as const).flatMap((s) => {
        const d = a.done.get(date)?.[s];
        return d && d.count > 0 ? [[s, { minutes: round(d.min), distance_m: round(d.m) }]] : [];
      }),
    ),
    notes: plan.notes.filter((n) => n.date === date).map((n) => ({ id: n.id, kind: n.kind, by: n.by, body: n.body })),
  }));
}

const raceOut = (r: RaceEstimate | null) =>
  r && {
    finish: fmtRaceTime(r.totalSec),
    likely_range: `${fmtRaceTime(r.lowSec)} to ${fmtRaceTime(r.highSec)}`,
    swim: fmtRaceTime(r.swimSec),
    bike: fmtRaceTime(r.bikeSec),
    run: fmtRaceTime(r.runSec),
  };

const showBenchmark: Record<BenchmarkKind, (v: number) => string> = { ftp_w: (v) => `${round(v)} W`, run_5k_sec: fmtRaceTime, swim_100_sec: fmtRaceTime };

const changesOut = (changes: Awaited<ReturnType<typeof listChanges>>) =>
  changes.map((c) => ({ id: c.id, at: c.at, by: c.by, via: c.via, what: describeChange(c), entity: c.entity, entity_id: c.entityId, action: c.action }));

const scoreOut = (r: ScoreReport) => ({
  now: round(r.now, 1),
  change_last_7_days: round(r.weekChange, 1),
  if_plan_done_exactly: round(r.planNow, 1),
  against_plan: gapWords(r.gap),
  race_day: { likely: round(r.raceDay.likely, 1), every_session_from_here: round(r.raceDay.every, 1), plan_done_exactly: round(r.raceDay.plan, 1) },
});

/* ------------------------------------------------------------------ */
/* Read                                                                */
/* ------------------------------------------------------------------ */

/** What he filled in on /plan/settings; null where he left it empty. */
const profileOut = (s: PlanSettings, today: string) => ({
  name: s.name || null,
  birth_date: s.birthDate || null,
  age: ageOn(s.birthDate, today),
  home: s.home || null,
  height_cm: s.heightCm,
  weight_kg: s.weightKg,
  resting_hr: s.restingHr,
  max_hr: s.maxHr,
  threshold_hr_bike: s.thresholdHrBike,
  threshold_hr_run: s.thresholdHrRun,
  health: s.health || null,
  gear: s.gear || null,
  fuel: s.fuel || null,
  about: s.about || null,
  page: "https://www.againstheartdisease.xyz/plan/settings",
});

export async function getPlanOverview() {
  const [{ plan, activities, a, acts }, changes] = await Promise.all([load(), listChanges({ limit: 50 })]);
  const current = (kind: BenchmarkKind) => {
    const b = benchmarkAt(plan.benchmarks, kind, a.today);
    return b && { result: showBenchmark[kind](b.value), value: b.value, date: b.date, note: b.note };
  };
  return {
    today: a.today,
    day: fmtPlanDay(a.today),
    time_zone: plan.settings.timeZone,
    day_number: dayNumber(a.today),
    days_to_race: daysToRace(a.today),
    block: a.block && { name: a.block.block.name, week_of_block: a.block.weekOf, weeks_in_block: a.block.weeks, focus: a.block.block.focus },
    this_week: weekOut(plan, a, a.week),
    days: daysOut(plan, a, acts, a.today, addDays(a.today, 1) > RACE_DAY ? a.today : addDays(a.today, 1)),
    plan_done_so_far: {
      percent: a.soFar.ratio === null ? null : round(a.soFar.ratio * 100),
      percent_last_four_weeks: a.lastFourWeeks.ratio === null ? null : round(a.lastFourWeeks.ratio * 100),
      by_sport: Object.fromEntries(
        ENDURANCE.map((s) => {
          const share = shareDone(s, a.soFar.planned[s], a.soFar.done[s]);
          return [s, share === null ? null : round(share * 100)];
        }),
      ),
    },
    filippo_score: scoreOut(scoreReport(plan, activities, a)),
    projected_race: { 
      note: "An estimate from his tests, his longest sessions and the plan, not a promise. race_day assumes he keeps doing the share of the plan in assumed_share_done, in the usual wind; race_day_stretch is every session done and a calm day.",
      goal: fmtRaceTime(plan.settings.goalSec),
      today: raceOut(a.raceNow),
      race_day: raceOut(a.raceDay),
      aero_bars_from: plan.settings.aeroBarsFrom || null,
      race_day_stretch: raceOut(a.raceStretch),
      assumed_share_done: Object.fromEntries(ENDURANCE.map((s) => [s, `${round(a.follow[s] * 100)}%`])),
    },
    tests: { bike_ftp: current("ftp_w"), run_5k: current("run_5k_sec"), swim_100m: current("swim_100_sec") },
    blocks: plan.blocks.map((b) => ({ id: b.id, name: b.name, weeks: `${b.startWeek}-${b.endWeek}`, focus: b.focus, key_sessions: b.keySessions })),
    standing_notes: plan.settings.reference,
    profile: profileOut(plan.settings, a.today),
    edits_by_him: changesOut(changes.filter((c) => c.via === "app").slice(0, 10)),
    page: "https://www.againstheartdisease.xyz/plan",
  };
}

/** Days of the score's log given when nobody asks for more. */
const SCORE_LOG_DAYS = 14;

export async function getFilippoScore(args: { days?: number | null }) {
  const { plan, activities, a } = await load();
  const r = scoreReport(plan, activities, a);
  return {
    today: r.today,
    note: `Estimated fitness: a session adds its load / 42, and 1/42 of the score leaks away each night. Today's leak has not happened yet. Lifting does not count.`,
    ...scoreOut(r),
    peak: { date: r.peak.date, score: round(r.peak.score, 1) },
    by_sport: Object.fromEntries(r.bySport.map((s) => [s.sport, { now: round(s.now, 1), if_plan_done_exactly: round(s.plan, 1), a_week_ago: round(s.weekAgo, 1), race_day_likely: round(s.raceDay, 1) }])),
    why_it_differs_from_the_plan: r.reasons.map((x) => ({ reason: REASON[x.kind], points: round(x.points, 1), biggest: x.from.slice(0, 3).map((f) => ({ date: f.date, sport: f.sport, title: f.title, points: round(f.points, 2) })) })),
    next_7_days: {
      until: r.next.until,
      score_if_all_done: round(r.next.all, 1),
      score_if_nothing_done: round(r.next.none, 1),
      sessions: r.next.sessions.map((s) => ({ ...s, points: round(s.points, 1) })),
    },
    log: r.log.slice(0, args.days ?? SCORE_LOG_DAYS).map((d) => ({
      date: d.date,
      score: round(d.score, 1),
      change: round(d.change, 1),
      leaked: round(d.fade, 1),
      sessions: d.entries.map((e) => ({ sport: e.sport, title: e.title, points: round(e.points, 1), planned_points: round(e.planned, 1), what: describeEntry(e) })),
    })),
    page: "https://www.againstheartdisease.xyz/plan?view=score",
  };
}

export async function getPlan(args: { from?: string | null; to?: string | null; week?: number | null }) {
  let { from, to } = args;
  if (args.week != null) {
    if (args.week < 1 || args.week > TRAINING_WEEKS) throw new McpToolError(`Weeks run from 1 to ${TRAINING_WEEKS}.`);
    from = weekStartFor(args.week);
    to = addDays(from, 6);
  }
  const { plan, a, acts } = await load();
  from ??= a.today;
  const range = validateRange(from, to ?? addDays(from, 6), 42);
  const start = range.from < TRAINING_START ? TRAINING_START : range.from;
  const end = range.to > RACE_DAY ? RACE_DAY : range.to;
  if (start > end) throw new McpToolError(`The plan runs from ${TRAINING_START} to ${RACE_DAY}.`);
  const weeks = [...new Set(eachDay(start, end).map(weekNumber))];
  return { today: a.today, weeks: weeks.map((w) => weekOut(plan, a, w)), days: daysOut(plan, a, acts, start, end) };
}

export async function listPlanChanges(args: { since?: string | null; after_id?: number | null; made_in?: "app" | "mcp" | null; limit?: number }) {
  if (args.since && Number.isNaN(Date.parse(args.since))) throw new McpToolError("since must be a date or a timestamp such as 2026-12-23T16:00:00Z.");
  const limit = args.limit ?? 50;
  const found = await listChanges({ since: args.since ?? undefined, afterId: args.after_id ?? undefined, limit: 200 });
  const changes = found.filter((c) => !args.made_in || c.via === args.made_in);
  return { count: Math.min(changes.length, limit), more: changes.length > limit || found.length === 200, latest_id: found[0]?.id ?? args.after_id ?? null, changes: changesOut(changes.slice(0, limit)) };
}

/* ------------------------------------------------------------------ */
/* Write                                                               */
/* ------------------------------------------------------------------ */

export interface SessionFields {
  date?: string;
  sport?: SportBucket;
  title?: string;
  details?: string | null;
  distance_m?: number | null;
  minutes?: number | null;
  intensity?: Intensity;
  rpe?: string | null;
  target?: string | null;
  position?: number;
  start_time?: string | null;
  status?: "done" | "skipped" | null;
  actual_distance_m?: number | null;
  actual_minutes?: number | null;
}

function toPatch(f: SessionFields): ItemPatch {
  const all: ItemPatch = {
    date: f.date,
    sport: f.sport,
    title: f.title,
    details: f.details,
    distanceM: f.distance_m,
    minutes: f.minutes,
    intensity: f.intensity,
    rpe: f.rpe,
    target: f.target,
    position: f.position,
    startTime: f.start_time,
    status: f.status,
    actualDistanceM: f.actual_distance_m,
    actualMinutes: f.actual_minutes,
  };
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v !== undefined));
}

/** Weekly totals after a write, so the caller can report them without another call. */
async function after(dates: string[]) {
  const { plan, a, acts } = await load();
  const weeks = [...new Set(dates.map(weekNumber))].sort((x, y) => x - y);
  return { plan, a, acts, weeks: weeks.map((w) => weekOut(plan, a, w)), projected_race_day: raceOut(a.raceDay) };
}

export async function addPlanSessions(args: { sessions: (SessionFields & { date: string; sport: SportBucket; title: string })[]; by?: string | null }) {
  const added: PlanItem[] = [];
  let stopped: string | null = null;
  for (const s of args.sessions) {
    try {
      added.push(await addItem({ ...toPatch(s), date: s.date, sport: s.sport, title: s.title }, actor(args.by)));
    } catch (err) {
      if (added.length === 0) throw err;
      stopped = `Stopped at "${s.title}" on ${s.date}: ${err instanceof Error ? err.message : "it could not be saved"} Nothing from it onwards was added.`;
      break;
    }
  }
  const { a, acts, weeks, projected_race_day } = await after(added.map((i) => i.date));
  return { added: added.map((i) => ({ date: i.date, ...sessionOut(i, a, acts) })), stopped, weeks, projected_race_day };
}

export async function updatePlanSession(args: { id: string; fields: SessionFields & { strava_activity_ids?: string[] | null }; version?: number | null; by?: string | null }) {
  const ids = args.fields.strava_activity_ids;
  const links: LinkEdit | undefined = ids === undefined ? undefined : ids === null ? { kind: "auto" } : { kind: "set", ids };
  const { before, after: now } = await updateItem(args.id, toPatch(args.fields), actor(args.by), args.version ?? undefined, links);
  const { a, acts, weeks, projected_race_day } = await after([before.date, now.date]);
  return { before: { date: before.date, ...plannedOut(before) }, after: { date: now.date, ...sessionOut(now, a, acts) }, weeks, projected_race_day };
}

export async function removePlanSession(args: { id: string; by?: string | null }) {
  const { plan } = await load();
  const item = plan.items.find((i) => i.id === args.id);
  if (!item) throw new McpToolError(`No session has the id ${args.id}.`);
  await removeRow("item", args.id, actor(args.by));
  const { weeks, projected_race_day } = await after([item.date]);
  return { removed: { id: item.id, date: item.date, title: item.title }, note: "He can bring it back with Undo on the page.", weeks, projected_race_day };
}

export async function scalePlanWeeks(args: { from_week: number; to_week?: number | null; percent: number; by?: string | null }) {
  const changed = await scaleWeeks({ fromWeek: args.from_week, toWeek: args.to_week ?? args.from_week, percent: args.percent }, actor(args.by));
  const { weeks, projected_race_day } = await after(changed.map((c) => c.after.date));
  const size = (i: PlanItem) => ({ distance_m: i.distanceM, minutes: i.minutes });
  return { changed: changed.map((c) => ({ id: c.after.id, date: c.after.date, title: c.after.title, before: size(c.before), after: size(c.after) })), weeks, projected_race_day };
}

export async function updatePlanWeek(args: { week: number; focus?: string; recovery?: boolean; notes?: string | null; by?: string | null }) {
  const patch = Object.fromEntries(Object.entries({ focus: args.focus, recovery: args.recovery, notes: args.notes }).filter(([, v]) => v !== undefined));
  if (Object.keys(patch).length === 0) throw new McpToolError("Give focus, recovery or notes.");
  await updateWeek(args.week, patch, actor(args.by));
  const { plan, a } = await load();
  return weekOut(plan, a, args.week);
}

export async function updatePlanBlock(args: { id: string; name?: string; start_week?: number; end_week?: number; focus?: string | null; key_sessions?: string | null; by?: string | null }) {
  const patch = Object.fromEntries(
    Object.entries({ name: args.name, startWeek: args.start_week, endWeek: args.end_week, focus: args.focus, keySessions: args.key_sessions }).filter(([, v]) => v !== undefined),
  );
  if (Object.keys(patch).length === 0) throw new McpToolError("Give at least one field to change.");
  await updateBlock(args.id, patch, actor(args.by));
  const { blocks } = await loadPlan();
  return { blocks: blocks.map((b) => ({ id: b.id, name: b.name, weeks: `${b.startWeek}-${b.endWeek}`, focus: b.focus, key_sessions: b.keySessions })) };
}

export async function updatePlanSettings(args: {
  time_zone?: string;
  weight_kg?: number;
  goal_sec?: number;
  threshold_hr_bike?: number;
  threshold_hr_run?: number;
  aero_bars_from?: string;
  standing_notes?: string;
  name?: string;
  birth_date?: string;
  home?: string;
  height_cm?: number | null;
  resting_hr?: number | null;
  max_hr?: number | null;
  health?: string;
  gear?: string;
  fuel?: string;
  about?: string;
  by?: string | null;
}) {
  return updateSettings(
    {
      timeZone: args.time_zone,
      weightKg: args.weight_kg,
      goalSec: args.goal_sec,
      thresholdHrBike: args.threshold_hr_bike,
      thresholdHrRun: args.threshold_hr_run,
      aeroBarsFrom: args.aero_bars_from,
      reference: args.standing_notes,
      name: args.name,
      birthDate: args.birth_date,
      home: args.home,
      heightCm: args.height_cm,
      restingHr: args.resting_hr,
      maxHr: args.max_hr,
      health: args.health,
      gear: args.gear,
      fuel: args.fuel,
      about: args.about,
    },
    actor(args.by),
  );
}

export async function addTestResult(args: { date: string; kind: BenchmarkKind; value: number; note?: string | null; by?: string | null }) {
  const b = await addBenchmark(args, actor(args.by));
  const { a } = await load();
  return { id: b.id, date: b.date, kind: b.kind, result: showBenchmark[b.kind](b.value), projected_race_day: raceOut(a.raceDay) };
}

export async function postPlanNote(args: { date: string; body: string; kind?: NoteKind; replace?: boolean; by?: string | null }) {
  const kind = args.kind ?? "note";
  const { note, replaced } = await addNote({ date: args.date, kind, body: args.body, replaceKind: args.replace ?? kind === "briefing" }, actor(args.by));
  return { id: note.id, date: note.date, day: fmtPlanDay(note.date), kind: note.kind, replaced };
}

export async function removePlanNote(args: { id: string; by?: string | null }) {
  await removeRow("note", args.id, actor(args.by));
  return { removed: args.id };
}
