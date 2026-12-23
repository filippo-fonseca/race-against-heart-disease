import "server-only";
import { db } from "../training/db";
import { RACE_DAY, TRAINING_START, TRAINING_WEEKS, addDays, todayISO, weekStartFor } from "../training/dates";
import { listActivities } from "../training/queries";
import type { SportBucket } from "../training/types";
import { PlanInputError, assertNoteDate, assertPlanDate, cleanItemPatch, estimateMinutes, scaleEasy, withScaling, type ItemPatch } from "./edit";
import { editLinks, matchLinks, type LinkEdit } from "./links";
import { recorded } from "./schedule";
import {
  BENCHMARK_KINDS,
  type Benchmark,
  type BenchmarkKind,
  type ChangeEntity,
  type NoteKind,
  type Plan,
  type PlanBlock,
  type PlanChange,
  type PlanItem,
  type PlanNote,
  type PlanSettings,
  type PlanWeek,
} from "./types";

/**
 * Reads and writes of training.plan_*. Private data: callers must already
 * have checked the admin session (page, Server Actions) or the MCP token.
 * Nothing here is cached. The database logs every change by trigger, from the
 * `updated_by` / `updated_via` each write carries.
 */

/** Who is writing, and from where. */
export interface Actor {
  by: string;
  via: "app" | "mcp";
}

type Row = Record<string, unknown>;
type Table = "plan_items" | "plan_weeks" | "plan_blocks" | "plan_notes" | "plan_benchmarks" | "plan_settings";

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const str = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

const toItem = (r: Row): PlanItem => ({
  id: String(r.id),
  date: String(r.date),
  position: Number(r.position),
  startTime: str(r.start_time)?.slice(0, 5) ?? null,
  sport: r.sport as SportBucket,
  title: String(r.title),
  details: str(r.details),
  distanceM: num(r.distance_m),
  minutes: num(r.minutes),
  intensity: r.intensity as PlanItem["intensity"],
  rpe: str(r.rpe),
  target: str(r.target),
  status: r.status as PlanItem["status"],
  actualDistanceM: num(r.actual_distance_m),
  actualMinutes: num(r.actual_minutes),
  stravaPicked: (r.strava_picked as string[] | null) ?? [],
  stravaRemoved: (r.strava_removed as string[] | null) ?? [],
  version: Number(r.version),
});

const ITEM_COLUMN: Record<keyof ItemPatch, string> = {
  date: "date",
  position: "position",
  startTime: "start_time",
  sport: "sport",
  title: "title",
  details: "details",
  distanceM: "distance_m",
  minutes: "minutes",
  intensity: "intensity",
  rpe: "rpe",
  target: "target",
  status: "status",
  actualDistanceM: "actual_distance_m",
  actualMinutes: "actual_minutes",
  stravaPicked: "strava_picked",
  stravaRemoved: "strava_removed",
};

function itemRow(patch: ItemPatch): Row {
  return Object.fromEntries(Object.entries(patch).flatMap(([k, v]) => (v === undefined ? [] : [[ITEM_COLUMN[k as keyof ItemPatch], v]])));
}

const toWeek = (r: Row): PlanWeek => ({ week: Number(r.week), focus: String(r.focus), recovery: Boolean(r.recovery), notes: str(r.notes), version: Number(r.version) });
const toBlock = (r: Row): PlanBlock => ({
  id: String(r.id),
  name: String(r.name),
  startWeek: Number(r.start_week),
  endWeek: Number(r.end_week),
  focus: str(r.focus),
  keySessions: str(r.key_sessions),
  version: Number(r.version),
});
const toNote = (r: Row): PlanNote => ({
  id: String(r.id),
  date: String(r.date),
  kind: r.kind as NoteKind,
  body: String(r.body),
  by: String(r.updated_by),
  createdAt: String(r.created_at),
  version: Number(r.version),
});
const toBenchmark = (r: Row): Benchmark => ({
  id: String(r.id),
  date: String(r.date),
  kind: r.kind as BenchmarkKind,
  value: Number(r.value),
  note: str(r.note),
  version: Number(r.version),
});

/** Keys of training.plan_settings and what holds until they are set. */
export const DEFAULT_SETTINGS: PlanSettings = {
  timeZone: "America/New_York",
  weightKg: 70,
  goalSec: 5.5 * 3600,
  thresholdHrBike: 170,
  thresholdHrRun: 175,
  aeroBarsFrom: "",
  reference: "",
};
const SETTING_KEY: Record<keyof PlanSettings, string> = {
  timeZone: "time_zone",
  weightKg: "weight_kg",
  goalSec: "goal_sec",
  thresholdHrBike: "threshold_hr_bike",
  thresholdHrRun: "threshold_hr_run",
  aeroBarsFrom: "aero_bars_from",
  reference: "reference",
};

async function rows(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<Row[]> {
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as Row[];
}

/* ------------------------------------------------------------------ */
/* Read                                                                */
/* ------------------------------------------------------------------ */

export async function loadSettings(): Promise<PlanSettings> {
  const stored = new Map((await rows(db().from("plan_settings").select("key, value"))).map((r) => [r.key, r.value]));
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const [field, key] of Object.entries(SETTING_KEY)) if (stored.has(key)) out[field] = stored.get(key);
  return out as unknown as PlanSettings;
}

export async function loadPlan(): Promise<Plan> {
  const live = (table: Table) => db().from(table).select("*").is("deleted_at", null);
  const [items, weeks, blocks, notes, benchmarks, settings] = await Promise.all([
    rows(live("plan_items").order("date").order("position")),
    rows(db().from("plan_weeks").select("*").order("week")),
    rows(live("plan_blocks").order("start_week")),
    rows(live("plan_notes").order("created_at", { ascending: false })),
    rows(live("plan_benchmarks").order("date")),
    loadSettings(),
  ]);
  return {
    items: items.map(toItem),
    weeks: weeks.map(toWeek),
    blocks: blocks.map(toBlock),
    notes: notes.map(toNote),
    benchmarks: benchmarks.map(toBenchmark),
    settings,
  };
}

export async function listChanges(opts: { since?: string; afterId?: number; limit?: number } = {}): Promise<PlanChange[]> {
  let q = db().from("plan_changes").select("*").order("id", { ascending: false }).limit(opts.limit ?? 20);
  if (opts.since) q = q.gt("at", opts.since);
  if (opts.afterId !== undefined) q = q.gt("id", opts.afterId);
  return (await rows(q)).map((r) => ({
    id: Number(r.id),
    at: String(r.at),
    by: String(r.changed_by),
    via: String(r.via),
    entity: r.entity as ChangeEntity,
    entityId: String(r.entity_id),
    action: r.action as PlanChange["action"],
    before: r.before as PlanChange["before"],
    after: r.after as PlanChange["after"],
  }));
}

/* ------------------------------------------------------------------ */
/* Write                                                               */
/* ------------------------------------------------------------------ */

const stamp = (actor: Actor): Row => ({ updated_by: actor.by, updated_via: actor.via });

const STALE = "This was changed while you had it open. It now shows the latest version, so make your edit again.";

/** Update one live row. With `version`, refuses to overwrite someone else's newer edit. */
async function update(table: Table, key: string, id: string | number, patch: Row, actor: Actor, version?: number): Promise<Row> {
  let q = db().from(table).update({ ...patch, ...stamp(actor) }).eq(key, id);
  if (version !== undefined) q = q.eq("version", version);
  const [row] = await rows(q.select("*"));
  if (row) return row;
  const [exists] = await rows(db().from(table).select("version").eq(key, id));
  throw new PlanInputError(exists ? STALE : `Nothing in the plan has the id ${id}.`);
}

async function insert(table: Table, row: Row, actor: Actor): Promise<Row> {
  const [created] = await rows(db().from(table).insert({ ...row, ...stamp(actor) }).select("*"));
  return created;
}

export async function getItem(id: string): Promise<PlanItem> {
  const [row] = await rows(db().from("plan_items").select("*").eq("id", id).is("deleted_at", null));
  if (!row) throw new PlanInputError(`No session has the id ${id}. It may have been removed.`);
  return toItem(row);
}

/** Position after everything else that day. */
async function lastPosition(date: string): Promise<number> {
  const [row] = await rows(db().from("plan_items").select("position").eq("date", date).is("deleted_at", null).order("position", { ascending: false }).limit(1));
  return row ? Number(row.position) + 1 : 0;
}

export async function addItem(input: ItemPatch & Pick<PlanItem, "date" | "sport" | "title">, actor: Actor): Promise<PlanItem> {
  const clean = cleanItemPatch(input);
  if (clean.minutes == null && clean.distanceM) clean.minutes = estimateMinutes(input.sport, clean.distanceM);
  if (clean.position === undefined) clean.position = await lastPosition(input.date);
  return toItem(await insert("plan_items", itemRow(clean), actor));
}

/** What an edit to a session's Strava links stores, worked out from what it is linked to right now. */
async function linkPatch(item: PlanItem, edit: LinkEdit): Promise<ItemPatch> {
  const [items, activities] = await Promise.all([
    rows(db().from("plan_items").select("*").is("deleted_at", null)),
    listActivities({ from: TRAINING_START, to: RACE_DAY }),
  ]);
  const acts = recorded(activities);
  return editLinks(item, matchLinks(items.map(toItem), acts).get(item.id) ?? [], edit, new Set(acts.map((a) => a.id)));
}

/** Edit a session, its Strava links included; distance and time scale together (see withScaling). */
export async function updateItem(id: string, patch: ItemPatch, actor: Actor, version?: number, links?: LinkEdit): Promise<{ before: PlanItem; after: PlanItem }> {
  const before = await getItem(id);
  const next = { ...(links ? await linkPatch(before, links) : {}), ...withScaling(before, cleanItemPatch(patch)) };
  if (next.date !== undefined && next.date !== before.date && next.position === undefined) next.position = await lastPosition(next.date);
  if (Object.keys(itemRow(next)).length === 0) throw new PlanInputError("Nothing to change was given.");
  // Always guard on a version: the scaling above was worked out from `before`.
  return { before, after: toItem(await update("plan_items", "id", id, itemRow(next), actor, version ?? before.version)) };
}

/** Move a session one place earlier or later in its day. */
export async function reorderItem(id: string, step: -1 | 1, actor: Actor): Promise<void> {
  const item = await getItem(id);
  const day = (await rows(db().from("plan_items").select("*").eq("date", item.date).is("deleted_at", null).order("position"))).map(toItem);
  const from = day.findIndex((i) => i.id === id);
  const to = from + step;
  if (to < 0 || to >= day.length) return;
  day.splice(to, 0, ...day.splice(from, 1));
  // The one he moved first, so the change log leads with it.
  const moved = day.map((it, position) => ({ it, position })).filter(({ it, position }) => it.position !== position);
  moved.sort((a, b) => Number(b.it.id === id) - Number(a.it.id === id));
  for (const { it, position } of moved) await update("plan_items", "id", it.id, { position }, actor);
}

/** Make weeks lighter or bigger (see scaleEasy), from tomorrow on: today may already be under way. */
export async function scaleWeeks(input: { fromWeek: number; toWeek: number; percent: number }, actor: Actor): Promise<{ before: PlanItem; after: PlanItem }[]> {
  const { fromWeek, toWeek, percent } = input;
  if (![fromWeek, toWeek].every((w) => Number.isInteger(w) && w >= 1 && w <= TRAINING_WEEKS) || toWeek < fromWeek) {
    throw new PlanInputError(`Weeks run from 1 to ${TRAINING_WEEKS}.`);
  }
  const { timeZone } = await loadSettings();
  const tomorrow = addDays(todayISO(timeZone), 1);
  const start = weekStartFor(fromWeek);
  const from = start < tomorrow ? tomorrow : start;
  const to = addDays(weekStartFor(toWeek), 6);
  const items = (await rows(db().from("plan_items").select("*").gte("date", from).lte("date", to).is("deleted_at", null).order("date").order("position"))).map(toItem);
  const edits = scaleEasy(items, from, to, percent);
  if (edits.length === 0) throw new PlanInputError("There are no easy runs or rides left there to change.");
  const out: { before: PlanItem; after: PlanItem }[] = [];
  for (const { item, patch } of edits) out.push(await updateItem(item.id, patch, actor, item.version));
  return out;
}

export async function removeRow(entity: "item" | "note" | "benchmark", id: string, actor: Actor): Promise<void> {
  const table = ({ item: "plan_items", note: "plan_notes", benchmark: "plan_benchmarks" } as const)[entity];
  await update(table, "id", id, { deleted_at: new Date().toISOString() }, actor);
}

export async function updateWeek(week: number, patch: Partial<Omit<PlanWeek, "week" | "version">>, actor: Actor, version?: number): Promise<PlanWeek> {
  if (!Number.isInteger(week) || week < 1 || week > TRAINING_WEEKS) throw new PlanInputError(`Weeks run from 1 to ${TRAINING_WEEKS}.`);
  return toWeek(await update("plan_weeks", "week", week, { ...patch }, actor, version));
}

export async function updateBlock(id: string, patch: Partial<Omit<PlanBlock, "id" | "version">>, actor: Actor, version?: number): Promise<PlanBlock> {
  const all = (await rows(db().from("plan_blocks").select("*").is("deleted_at", null))).map(toBlock);
  const before = all.find((b) => b.id === id);
  if (!before) throw new PlanInputError(`No block has the id ${id}.`);
  const next = { ...before, ...patch };
  if (!next.name.trim()) throw new PlanInputError("Give the block a name.");
  if (![next.startWeek, next.endWeek].every((w) => Number.isInteger(w) && w >= 1 && w <= TRAINING_WEEKS) || next.endWeek < next.startWeek) {
    throw new PlanInputError(`A block has to start and end between week 1 and week ${TRAINING_WEEKS}, in that order.`);
  }
  const row = toBlock(
    await update(
      "plan_blocks",
      "id",
      id,
      { name: next.name.trim(), start_week: next.startWeek, end_week: next.endWeek, focus: next.focus, key_sessions: next.keySessions },
      actor,
      version,
    ),
  );
  // Neighbours give way, so every week keeps exactly one block.
  for (const b of all) {
    if (b.id === id) continue;
    if (b.startWeek < before.startWeek && (b.endWeek >= next.startWeek || b.endWeek === before.startWeek - 1)) {
      const end = Math.max(b.startWeek, next.startWeek - 1);
      if (end !== b.endWeek) await update("plan_blocks", "id", b.id, { end_week: end }, actor);
    } else if (b.startWeek > before.startWeek && (b.startWeek <= next.endWeek || b.startWeek === before.endWeek + 1)) {
      const start = Math.min(b.endWeek, next.endWeek + 1);
      if (start !== b.startWeek) await update("plan_blocks", "id", b.id, { start_week: start }, actor);
    }
  }
  return row;
}

/** Post a note on a day. `replaceKind` swaps out that day's earlier note of the same kind (a re-sent briefing). */
export async function addNote(input: { date: string; kind: NoteKind; body: string; replaceKind?: boolean }, actor: Actor): Promise<{ note: PlanNote; replaced: number }> {
  assertNoteDate(input.date);
  const body = input.body.trim();
  if (!body) throw new PlanInputError("The note is empty.");
  if (body.length > 8000) throw new PlanInputError("Keep a note under 8,000 characters.");
  const old = input.replaceKind
    ? await rows(db().from("plan_notes").select("id").eq("date", input.date).eq("kind", input.kind).is("deleted_at", null))
    : [];
  const note = toNote(await insert("plan_notes", { date: input.date, kind: input.kind, body }, actor));
  for (const o of old) await removeRow("note", String(o.id), actor);
  return { note, replaced: old.length };
}

export async function updateNote(id: string, body: string, actor: Actor, version?: number): Promise<PlanNote> {
  if (!body.trim()) throw new PlanInputError("The note is empty.");
  return toNote(await update("plan_notes", "id", id, { body: body.trim() }, actor, version));
}

const BENCHMARK_RANGE: Record<BenchmarkKind, [number, number]> = { ftp_w: [80, 500], run_5k_sec: [780, 2400], swim_100_sec: [55, 240] };

export async function addBenchmark(input: { date: string; kind: BenchmarkKind; value: number; note?: string | null }, actor: Actor): Promise<Benchmark> {
  assertPlanDate(input.date);
  if (!BENCHMARK_KINDS.includes(input.kind)) throw new PlanInputError("Unknown kind of test.");
  const [lo, hi] = BENCHMARK_RANGE[input.kind];
  if (!(input.value >= lo && input.value <= hi)) throw new PlanInputError(`That result looks wrong: expected ${lo} to ${hi} ${input.kind === "ftp_w" ? "watts" : "seconds"}.`);
  return toBenchmark(await insert("plan_benchmarks", { date: input.date, kind: input.kind, value: input.value, note: input.note?.trim() || null }, actor));
}

const SETTING_RANGE: Partial<Record<keyof PlanSettings, [number, number]>> = {
  weightKg: [35, 150],
  goalSec: [3.5 * 3600, 8.5 * 3600],
  thresholdHrBike: [100, 220],
  thresholdHrRun: [100, 220],
};

export async function updateSettings(patch: Partial<PlanSettings>, actor: Actor): Promise<PlanSettings> {
  const entries = (Object.entries(patch) as [keyof PlanSettings, string | number | undefined][]).filter(([, v]) => v !== undefined);
  if (entries.length === 0) throw new PlanInputError("Nothing to change was given.");
  for (const [k, v] of entries) {
    const range = SETTING_RANGE[k];
    if (range && !(typeof v === "number" && v >= range[0] && v <= range[1])) throw new PlanInputError(`${SETTING_KEY[k]} has to be between ${range[0]} and ${range[1]}.`);
    if (k === "aeroBarsFrom" && v !== "") assertPlanDate(String(v));
    if (k === "timeZone") {
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: String(v) });
      } catch {
        throw new PlanInputError(`"${String(v)}" is not a time zone name (try America/Chicago or America/New_York).`);
      }
    }
  }
  const { error } = await db()
    .from("plan_settings")
    .upsert(entries.map(([k, value]) => ({ key: SETTING_KEY[k], value, ...stamp(actor) })), { onConflict: "key" });
  if (error) throw error;
  return loadSettings();
}

/* ------------------------------------------------------------------ */
/* Undo                                                                */
/* ------------------------------------------------------------------ */

const TABLE: Record<ChangeEntity, [Table, string]> = {
  item: ["plan_items", "id"],
  week: ["plan_weeks", "week"],
  block: ["plan_blocks", "id"],
  note: ["plan_notes", "id"],
  benchmark: ["plan_benchmarks", "id"],
  setting: ["plan_settings", "key"],
};

/**
 * Put rows back to how they were before a run of changes made together, or
 * before a single one. Refused if any of them has been changed again since.
 */
export async function undoChanges(ids: number[], actor: Actor): Promise<void> {
  const picked = await rows(db().from("plan_changes").select("*").in("id", ids).order("id"));
  if (picked.length === 0 || picked.length !== new Set(ids).size) throw new PlanInputError("That change is no longer there.");
  // Per row, only its oldest change matters: going back to before that undoes the rest.
  const byRow = new Map<string, { first: Row; last: number }>();
  for (const c of picked) {
    const k = `${c.entity}|${c.entity_id}`;
    byRow.set(k, { first: byRow.get(k)?.first ?? c, last: Number(c.id) });
  }
  const targets = [...byRow.values()];
  for (const { first, last } of targets) {
    const [later] = await rows(
      db().from("plan_changes").select("id").eq("entity", first.entity as string).eq("entity_id", first.entity_id as string).gt("id", last).limit(1),
    );
    if (later) throw new PlanInputError("It has been changed again since, so undo the newer change first.");
    if (first.action === "added" && first.entity === "setting") throw new PlanInputError("A first value can only be changed, not undone.");
  }
  for (const { first } of targets) {
    const [table, key] = TABLE[first.entity as ChangeEntity];
    const patch: Row = first.action === "added" ? { deleted_at: new Date().toISOString() } : { ...(first.before as Row) };
    delete patch[key];
    await update(table, key, first.entity_id as string, patch, actor);
  }
}
