import { bucketOf, toSport, type Activity, type ActivityPhoto, type ActivityTrace } from "./types";
import { db, toActivityRow, type AthleteRow } from "./db";
import { keepUploadedPhotos } from "./photos";
import { placeName } from "./place";
import {
  getActivity,
  getActivityLaps,
  getActivityStreams,
  getValidToken,
  listActivities,
  nearRateLimit,
  normalizeActivity,
  StravaError,
  type StravaSummaryActivity,
} from "./strava";
import { TRACE_VERSION, buildTrace } from "./trace";

/**
 * Strava → Supabase. The webhook calls `syncActivity`; the cron and the
 * backfill script call `syncAthlete`. Pages never touch this module.
 */

/** Training starts here; nothing earlier is synced. */
export const TRAINING_START = new Date("2026-11-02T00:00:00Z");
/** The same day as a local date, for a single activity's own `date`. */
const TRAINING_START_DAY = TRAINING_START.toISOString().slice(0, 10);

export interface SyncStats {
  athlete: string;
  /** Summaries seen in the listing. */
  listed: number;
  /** Rows written (summary or detail). */
  upserted: number;
  /** Rows enriched with the detail + photos calls. */
  detailed: number;
  /** Already detailed; left alone. */
  skipped: number;
  /** Route maps and graphs built for activities that had none. */
  traced: number;
  /** Stopped early because the request budget or Strava's limit was reached. */
  budgetExhausted: boolean;
  errors: string[];
}

/** Most routes and graphs filled in per run, to stay inside the sync route's 60 s. */
const TRACE_BUDGET = 40;

/** How often a read-merge-write is retried when another writer got there first. */
const WRITE_ATTEMPTS = 5;

interface PhotoState {
  photos: ActivityPhoto[] | null;
  updated_at: string;
}

async function readPhotoState(id: number): Promise<PhotoState | null> {
  const { data, error } = await db()
    .from("activities")
    .select("photos, updated_at")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return (data as PhotoState | null) ?? null;
}

/**
 * A write stamp strictly later than `prior`, so every write changes
 * `updated_at` and a writer holding the old stamp always notices.
 */
export function nextStamp(prior: string | null | undefined, now = Date.now()): string {
  const before = prior ? Date.parse(prior) : NaN;
  return new Date(Number.isFinite(before) ? Math.max(now, before + 1) : now).toISOString();
}

/**
 * Insert or replace one activity. Photos uploaded through the MCP server are
 * carried over from the stored row, so a Strava resync (which rebuilds the
 * photo list from Strava) does not drop them.
 *
 * The row is written with optimistic concurrency on `updated_at`: if
 * anything (typically `add_photo` racing the webhook right after
 * `log_activities`) changed the row between the read and the write, the
 * write matches nothing and the merge is redone on the fresh row.
 */
export async function upsertActivity(activity: Activity, raw: unknown = null): Promise<void> {
  const id = Number(activity.id);
  for (let attempt = 1; ; attempt++) {
    const prior = await readPhotoState(id);
    const photos = keepUploadedPhotos(activity.photos, prior?.photos);
    const row = { ...toActivityRow({ ...activity, photos }, raw), updated_at: nextStamp(prior?.updated_at) };
    if (!prior) {
      const { error } = await db().from("activities").insert(row);
      if (!error) return;
      // 23505: the row was created concurrently; merge into it instead.
      if (error.code !== "23505" || attempt >= WRITE_ATTEMPTS) throw error;
      continue;
    }
    const { data, error } = await db()
      .from("activities")
      .update(row)
      .eq("id", id)
      .eq("updated_at", prior.updated_at)
      .select("id");
    if (error) throw error;
    if (Array.isArray(data) && data.length > 0) return;
    if (attempt >= WRITE_ATTEMPTS) throw new Error(`Activity ${id} kept changing during the write; try again.`);
  }
}

/**
 * Read-modify-write of one activity's photo list (used by the MCP photo
 * tools), with the same optimistic concurrency as `upsertActivity`, so an
 * upload and a Strava resync landing together cannot erase each other.
 * `change` gets the current list and returns the new one. Returns null when
 * the activity does not exist.
 */
export async function updateActivityPhotos(
  id: number | string,
  change: (photos: ActivityPhoto[]) => ActivityPhoto[],
): Promise<ActivityPhoto[] | null> {
  const key = Number(id);
  for (let attempt = 1; ; attempt++) {
    const prior = await readPhotoState(key);
    if (!prior) return null;
    const photos = change(Array.isArray(prior.photos) ? prior.photos : []);
    const { data, error } = await db()
      .from("activities")
      .update({ photos, updated_at: nextStamp(prior.updated_at) })
      .eq("id", key)
      .eq("updated_at", prior.updated_at)
      .select("id");
    if (error) throw error;
    if (Array.isArray(data) && data.length > 0) return photos;
    if (attempt >= WRITE_ATTEMPTS) throw new Error(`Activity ${key} kept changing while saving photos; try again.`);
  }
}

export async function deleteActivity(id: number | string): Promise<void> {
  const { error } = await db().from("activities").delete().eq("id", Number(id));
  if (error) throw error;
}

/**
 * True for an id lower than every mirrored one. Strava numbers activities in
 * upload order, so it was uploaded before training started and the site has
 * nothing to update. The webhook asks before spending Strava requests: a bulk
 * edit of old activities sends it hundreds of events.
 */
export async function isOlderThanMirror(id: number): Promise<boolean> {
  const { data, error } = await db().from("activities").select("id").order("id", { ascending: true }).limit(1);
  if (error) throw error;
  const oldest = (data as { id: number }[] | null)?.[0];
  return oldest !== undefined && id < Number(oldest.id);
}

/**
 * Fetch one activity in full (detail + photos) and store it. One from before
 * training started is returned but not stored, unless it is mirrored already.
 */
export async function syncActivity(athlete: AthleteRow, id: number | string): Promise<Activity> {
  const token = await getValidToken(athlete);
  const { detail, photos } = await getActivity(token, id);
  const activity = normalizeActivity(athlete.slug, detail, photos, true);
  if (activity.date < TRAINING_START_DAY && !(await readPhotoState(Number(id)))) return activity;
  await upsertActivity(activity, detail);
  try {
    await syncTrace(token, detail);
  } catch (err) {
    // The card still works without its map and graph; the next cron run retries.
    console.warn(`strava: trace for ${id} failed`, err);
  }
  return activity;
}

/**
 * Build and store one activity's route, town and marquee graph (one Strava
 * request, two for a swim). An activity hidden on Strava gets an empty one, which also clears
 * whatever was stored before it was hidden.
 */
async function syncTrace(token: string, activity: StravaSummaryActivity): Promise<void> {
  const hidden = activity.private === true || activity.visibility === "only_me";
  const sport = bucketOf(toSport(activity.sport_type ?? activity.type ?? ""));
  let trace: ActivityTrace = { route: null, graph: null };
  if (!hidden) {
    const laps = sport === "swim" ? await getActivityLaps(token, activity.id) : [];
    const streams = await getActivityStreams(token, activity.id);
    // A virtual ride's GPS is a place in a game.
    if (/^Virtual/.test(activity.sport_type ?? "")) delete streams.latlng;
    const start = streams.latlng?.[0];
    trace = { ...buildTrace(sport, streams, laps), place: start ? await placeName(start) : null };
  }
  const { error } = await db()
    .from("activity_traces")
    .upsert({ activity_id: activity.id, version: TRACE_VERSION, trace, updated_at: new Date().toISOString() });
  if (error) throw error;
}

/** Ids whose stored trace is current. Null when the table cannot be read, so the sync leaves traces alone. */
async function loadTracedIds(ids: number[]): Promise<Set<number> | null> {
  if (ids.length === 0) return new Set();
  const { data, error } = await db()
    .from("activity_traces")
    .select("activity_id")
    .in("activity_id", ids)
    .eq("version", TRACE_VERSION);
  if (error) {
    console.warn("strava: activity_traces unavailable, skipping maps and graphs", error.message);
    return null;
  }
  return new Set(((data ?? []) as { activity_id: number }[]).map((r) => Number(r.activity_id)));
}

/**
 * Photo count Strava reported when each already-detailed activity was last
 * fetched, keyed by id. Activities missing from the map were never detailed.
 */
async function loadDetailedPhotoCounts(ids: number[]): Promise<Map<number, number>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await db()
    .from("activities")
    .select("id, total_photo_count:raw->total_photo_count")
    .in("id", ids)
    .eq("detailed", true);
  if (error) throw error;
  const out = new Map<number, number>();
  for (const r of (data ?? []) as { id: number; total_photo_count: unknown }[]) {
    out.set(Number(r.id), Number(r.total_photo_count ?? 0) || 0);
  }
  return out;
}

/**
 * Whether a listed activity needs the detail + photos calls. Strava sends no
 * webhook when photos are added after upload, so a detailed activity is
 * fetched again whenever the list's photo count differs from the stored one.
 */
export function needsDetail(summaryPhotoCount: number | undefined, storedPhotoCount: number | undefined): boolean {
  if (storedPhotoCount === undefined) return true;
  if (summaryPhotoCount === undefined) return false;
  return summaryPhotoCount !== storedPhotoCount;
}

/**
 * Pull every activity since `since` for one athlete. Listing costs one
 * request per 100 activities; each activity that is not yet detailed, or
 * whose photo count changed on Strava since it was, costs one or two more
 * (detail, then photos if there are any). `budget` caps the number of
 * activities enriched per run so two athletes on a 30-minute cron stay well
 * under Strava's 100 requests / 15 minutes. Anything left over is stored as a
 * summary (`detailed=false`) and picked up by the next run. Activities that
 * need nothing else get their route and graph built if they have none, one
 * request each, up to TRACE_BUDGET a run.
 */
export async function syncAthlete(
  athlete: AthleteRow,
  opts: { since?: Date; budget?: number } = {},
): Promise<SyncStats> {
  const since = opts.since ?? TRAINING_START;
  let budget = opts.budget ?? 25;
  const stats: SyncStats = {
    athlete: athlete.slug,
    listed: 0,
    upserted: 0,
    detailed: 0,
    skipped: 0,
    traced: 0,
    budgetExhausted: false,
    errors: [],
  };

  const token = await getValidToken(athlete);
  let traceBudget = Math.min(TRACE_BUDGET, budget * 2);

  for (let page = 1; ; page++) {
    const summaries = await listActivities(token, { after: since, page, perPage: 100 });
    if (summaries.length === 0) break;
    stats.listed += summaries.length;

    const storedPhotos = await loadDetailedPhotoCounts(summaries.map((s) => s.id));
    const traced = await loadTracedIds(summaries.map((s) => s.id));

    for (const summary of summaries) {
      if (!needsDetail(summary.total_photo_count, storedPhotos.get(summary.id))) {
        stats.skipped++;
        if (traced && !traced.has(summary.id)) {
          if (traceBudget <= 0 || nearRateLimit()) {
            stats.budgetExhausted = true;
            continue;
          }
          traceBudget--;
          try {
            await syncTrace(token, summary);
            stats.traced++;
          } catch (err) {
            stats.errors.push(`${summary.id} trace: ${describe(err)}`);
            if (err instanceof StravaError && err.status === 429) traceBudget = 0;
          }
        }
        continue;
      }
      const canDetail = budget > 0 && !nearRateLimit();
      if (!canDetail) {
        stats.budgetExhausted = true;
        await upsertActivity(normalizeActivity(athlete.slug, summary), summary);
        stats.upserted++;
        continue;
      }
      try {
        budget--;
        await syncActivity(athlete, summary.id);
        stats.detailed++;
        stats.upserted++;
      } catch (err) {
        stats.errors.push(`${summary.id}: ${describe(err)}`);
        if (err instanceof StravaError && err.status === 429) {
          stats.budgetExhausted = true;
          budget = 0;
        }
        // Keep the summary so the activity still shows up.
        await upsertActivity(normalizeActivity(athlete.slug, summary), summary);
        stats.upserted++;
      }
    }

    if (summaries.length < 100) break;
    if (nearRateLimit(5)) {
      stats.budgetExhausted = true;
      break;
    }
  }

  return stats;
}

function describe(err: unknown): string {
  if (err instanceof StravaError) return `${err.message} ${err.body.slice(0, 200)}`;
  return err instanceof Error ? err.message : String(err);
}
