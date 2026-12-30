import { loadAthleteRow, type AthleteRow } from "../training/db";
import { getActivity, listActivities } from "../training/queries";
import {
  createActivity,
  getReadRateLimit,
  getValidToken,
  nearRateLimit,
  normalizeActivity,
  StravaError,
  StravaWriteAccessError,
  updateActivity,
} from "../training/strava";
import { syncActivity, syncAthlete, TRAINING_START, type SyncStats } from "../training/sync";
import type { Activity } from "../training/types";
import {
  bucketOf,
  BUCKET_LABEL,
  buildStravaCreate,
  buildStravaUpdate,
  buildUnmirroredUpdate,
  checkBulkFields,
  compactActivity,
  createSequentially,
  parseActivityId,
  parseActivityIds,
  stravaActivityUrl,
  updateSequentially,
  type ActivityUpdateFields,
  type LogActivityInput,
  type PlannedCreate,
  type UpdateFailure,
} from "./activity-logic";
import { invalidateTraining } from "./cache";
import { assertDate, ATHLETE, McpToolError, todayForAthletes, TRAINING_START_DATE, validateRange } from "./validate";

/**
 * Activity tools. Strava is the single source of truth: these tools write
 * to Strava through its API, then pull the result back into the Supabase
 * mirror with `syncActivity` so the site shows it at once instead of waiting
 * for the webhook. They never insert, edit or delete mirror rows on their
 * own. Server only (Supabase, Strava).
 */

export const ACTIVITY_LIST_MAX_DAYS = 200;

/** Keep this many Strava requests in reserve; each logged session costs about three. */
const RATE_LIMIT_MARGIN = 10;

/** A bulk edit leaves more than that, so new workouts still sync while it runs. */
const BULK_RATE_LIMIT_MARGIN = 20;

/** A bulk edit starts nothing new after this long, to finish inside the route's 60 s. */
const BULK_TIME_BUDGET_MS = 40_000;

/** An activity that is already in the mirror (so it exists on Strava) and belongs to the tracked athlete. */
export async function requireActivity(id: number): Promise<Activity> {
  const activity = await getActivity(id);
  if (!activity) throw new McpToolError(`No activity with id ${id}. Call list_activities to find it, or resync_strava if it is new on Strava.`);
  if (activity.athlete !== ATHLETE) throw new McpToolError(`Activity ${id} is not one of ${ATHLETE}'s activities.`);
  return activity;
}

/** Turn Strava write failures into messages the bot can relay. */
function stravaFailure(err: unknown): never {
  if (err instanceof StravaWriteAccessError) {
    throw new McpToolError(err.message);
  }
  if (err instanceof StravaError) {
    throw new McpToolError(`${err.message}. Strava said: ${err.body.slice(0, 300) || "(no body)"}`);
  }
  throw err;
}

/** Filippo's athlete row, refusing to write when Strava is not linked. */
async function linkedAthlete(): Promise<AthleteRow> {
  const row = await loadAthleteRow(ATHLETE);
  if (!row || !row.refresh_token) {
    throw new McpToolError("Strava is not linked, so activities cannot be written. Run `npm run strava:auth` first.");
  }
  return row;
}


export async function listActivitiesTool(args: { from: string; to: string }) {
  const { from, to } = validateRange(args.from, args.to, ACTIVITY_LIST_MAX_DAYS);
  const rows = await listActivities({ from, to, athlete: ATHLETE });
  return {
    from,
    to,
    count: rows.length,
    activities: rows.map(compactActivity),
  };
}

/**
 * Create sessions on Strava, one at a time, and mirror each one right away.
 * Everything is validated before the first request. Same-day, same-sport
 * activities already on file block the call unless allow_duplicates is set:
 * a Strava activity cannot be deleted through the API, so a duplicate would
 * need the athlete to delete it in the Strava app.
 */
export async function logActivities(args: { activities: LogActivityInput[]; allow_duplicates?: boolean }) {
  if (args.activities.length === 0) throw new McpToolError("activities is empty.");
  const today = todayForAthletes();
  const planned: PlannedCreate[] = [];
  args.activities.forEach((input, index) => {
    planned.push({ index, athlete: ATHLETE, payload: buildStravaCreate(input, { today, index }) });
  });

  const athlete = await linkedAthlete();

  const dates = planned.map((p) => p.payload.start_date_local.slice(0, 10)).sort();
  const nearby = await listActivities({ athlete: ATHLETE, from: dates[0], to: dates[dates.length - 1] });
  const warnings: string[] = [];
  const clashes: string[] = [];
  for (const p of planned) {
    const date = p.payload.start_date_local.slice(0, 10);
    const sport = args.activities[p.index].sport;
    for (const c of nearby.filter((n) => n.date === date && bucketOf(n.sport) === sport)) {
      clashes.push(`activities[${p.index}]: there is already a ${BUCKET_LABEL[sport].toLowerCase()} session on ${date} ("${c.name}", id ${c.id}).`);
    }
    if (date < TRAINING_START_DATE) warnings.push(`activities[${p.index}]: ${date} is before day 1 of training (${TRAINING_START_DATE}), so the site will not show it.`);
  }
  if (clashes.length > 0 && !args.allow_duplicates) {
    throw new McpToolError(
      `Nothing was logged: ${clashes.join(" ")} If these are the same sessions, they are already on Strava. If they are really separate sessions, call again with allow_duplicates true.`,
    );
  }

  const result = await createSequentially(planned, {
    nearLimit: () => nearRateLimit(RATE_LIMIT_MARGIN),
    create: async (p) => {
      const token = await getValidToken(athlete);
      let created;
      try {
        created = await createActivity(token, p.payload);
      } catch (err) {
        stravaFailure(err);
      }
      // Mirror it now; the webhook will deliver the same activity again later.
      try {
        return { activity: compactActivity(await syncActivity(athlete, created.id)), sync_error: null };
      } catch (err) {
        return {
          activity: { id: String(created.id), name: created.name, strava_url: stravaActivityUrl(created.id) },
          sync_error: `Created on Strava but not mirrored yet (${err instanceof Error ? err.message : String(err)}); the webhook or resync_strava will bring it in.`,
        };
      }
    },
  });

  if (result.done.length > 0) invalidateTraining();
  return {
    logged: result.done.length,
    requested: planned.length,
    ids: result.done.map((d) => d.activity.id),
    activities: result.done.map((d) => d.activity),
    sync_errors: result.done.map((d) => d.sync_error).filter((e): e is string => e !== null),
    stopped_early: result.stopped
      ? {
          reason: result.stopped.reason,
          message: result.stopped.message,
          not_logged: result.remaining.map((p) => ({ index: p.index, name: p.payload.name, date: p.payload.start_date_local.slice(0, 10) })),
        }
      : null,
    warnings: [...warnings, ...(clashes.length > 0 ? clashes.map((c) => `Logged despite: ${c}`) : [])],
  };
}

/**
 * Edit one activity on Strava. One the site holds is mirrored again. One from
 * before training started is only changed on Strava (a single request, since
 * the answer to the edit is the edited activity) and never stored here.
 */
async function editActivity(athlete: AthleteRow, id: number, fields: ActivityUpdateFields) {
  const current = await getActivity(id);
  if (current && current.athlete !== ATHLETE) throw new McpToolError(`Activity ${id} is not one of ${ATHLETE}'s activities.`);
  const patch = current ? buildStravaUpdate(current, fields) : buildUnmirroredUpdate(fields);
  const saved = await updateActivity(await getValidToken(athlete), id, patch);
  if (patch.sport_type && saved.sport_type !== patch.sport_type) {
    throw new McpToolError(`Strava kept activity ${id} as ${saved.sport_type} instead of ${patch.sport_type}.`);
  }
  const edited = normalizeActivity(ATHLETE, saved);
  const onSite = current !== null || edited.date >= TRAINING_START_DATE;
  return { activity: onSite ? await syncActivity(athlete, id) : edited, onSite, changed: Object.keys(patch) };
}

/** A lost permission or a used-up limit fails every edit after it; Strava's own hiccups pass. */
function classifyUpdateFailure(err: unknown): UpdateFailure {
  if (err instanceof StravaWriteAccessError) return "stop";
  if (!(err instanceof StravaError)) return "skip";
  if (err.status === 429) return "stop";
  return err.status >= 500 ? "retry" : "skip";
}

/** Edit the Strava-updatable fields of one activity, or a few of them on several at once. */
export async function updateActivityTool(args: { id: string | number; fields: ActivityUpdateFields }) {
  const ids = parseActivityIds(args.id);
  if (ids.length > 1) return updateManyActivities(ids, args.fields);
  const athlete = await linkedAthlete();
  let result;
  try {
    result = await editActivity(athlete, ids[0], args.fields);
  } catch (err) {
    if (err instanceof StravaError && err.status === 404) {
      throw new McpToolError(`No activity with id ${ids[0]}. Call list_activities to find it, or resync_strava if it is new on Strava.`);
    }
    stravaFailure(err);
  }
  if (result.onSite) invalidateTraining();
  return {
    updated: compactActivity(result.activity),
    changed_fields: result.changed,
    on_site: result.onSite,
  };
}

async function updateManyActivities(ids: number[], fields: ActivityUpdateFields) {
  checkBulkFields(fields);
  buildUnmirroredUpdate(fields); // refuse an empty or malformed edit before the first request
  const athlete = await linkedAthlete();
  const startedAt = Date.now();
  let onSite = 0;
  const result = await updateSequentially(ids, {
    update: async (id) => {
      if ((await editActivity(athlete, id, fields)).onSite) onSite++;
    },
    classify: classifyUpdateFailure,
    mustStop: () => {
      if (nearRateLimit(BULK_RATE_LIMIT_MARGIN)) return "Strava's rate limit is nearly used up; send the rest after the next quarter hour.";
      if (Date.now() - startedAt > BULK_TIME_BUDGET_MS) return "Out of time for one call; send the rest in another.";
      return null;
    },
    pause: () => new Promise((resolve) => setTimeout(resolve, 1500)),
  });
  if (onSite > 0) invalidateTraining();
  const limits = getReadRateLimit();
  return {
    requested: ids.length,
    updated: result.updated.length,
    updated_ids: result.updated.map(String),
    on_site: onSite,
    failed: result.failed.map((f) => ({ id: String(f.id), message: f.message })),
    not_attempted: result.not_attempted.map(String),
    stopped_early: result.stopped_early,
    strava_requests: limits ? { last_15_min: `${limits.usage[0]} of ${limits.limit[0]}`, today_utc: `${limits.usage[1]} of ${limits.limit[1]}` } : null,
  };
}

/**
 * Strava's public API cannot delete activities, and the mirror must not
 * drift from Strava, so this only explains where to delete it. Once the
 * athlete deletes it in the Strava app, the webhook removes it from the site
 * (and deletes any photos uploaded to it).
 */
export async function deleteActivityTool(args: { id: string | number }) {
  const id = parseActivityId(args.id);
  const current = await requireActivity(id);
  return {
    deleted: false,
    activity: compactActivity(current),
    strava_url: stravaActivityUrl(id),
    message: `Strava's API does not allow deleting activities, so this has to be done in the Strava app or website: open ${stravaActivityUrl(id)}, then Actions (the ... menu) > Delete. The site removes it automatically within a minute of the deletion.`,
  };
}

export async function resyncStrava(args: { since?: string; budget?: number }) {
  const since = args.since ? new Date(`${assertDate(args.since, "since")}T00:00:00Z`) : TRAINING_START;
  // Inside the route's 60 s: a detail fetch is one or two Strava calls.
  const budget = Math.min(Math.max(args.budget ?? 20, 0), 40);
  const athlete = await loadAthleteRow(ATHLETE);
  if (!athlete || !athlete.refresh_token) {
    return { since: since.toISOString().slice(0, 10), budget, result: null, skipped_reason: "Strava is not linked; run `npm run strava:auth`." };
  }
  let result: SyncStats;
  try {
    result = await syncAthlete(athlete, { since, budget });
  } catch (err) {
    result = { athlete: athlete.slug, listed: 0, upserted: 0, detailed: 0, skipped: 0, traced: 0, budgetExhausted: false, errors: [err instanceof Error ? err.message : String(err)] };
  }
  if (result.upserted > 0 || result.traced > 0) invalidateTraining();
  return {
    since: since.toISOString().slice(0, 10),
    budget,
    result,
    note: result.budgetExhausted ? "Budget or Strava rate limit reached: some activities were stored as summaries and will be detailed by the next run." : null,
  };
}
