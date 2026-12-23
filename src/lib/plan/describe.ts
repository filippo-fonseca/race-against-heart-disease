import { SPORTS, type SportBucket } from "../training/types";
import type { PlanChange } from "./types";

/** Plain-language account of a change, for the page and the MCP tools. No em dashes, dates like "Thu Nov 12". */

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Thu Nov 12" */
export function fmtPlanDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return `${DAYS[(d.getUTCDay() + 6) % 7]} ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

const trim = (n: number, digits: number) => String(Number(n.toFixed(digits)));

/** "1,700 m" for swims, "6 km" otherwise. */
export function fmtDistance(sport: SportBucket, m: number): string {
  return sport === "swim" ? `${Math.round(m).toLocaleString("en-US")} m` : `${trim(m / 1000, 1)} km`;
}

/** "45 min", "2h 20m" */
export function fmtPlanMin(min: number): string {
  const m = Math.round(min);
  if (m < 100) return `${m} min`;
  return m % 60 === 0 ? `${m / 60}h` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

/** "4:52" for a race, "38:30" under an hour. */
export function fmtRaceTime(sec: number): string {
  const s = Math.round(sec);
  if (s < 3600) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const m = Math.round(s / 60);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

const LABEL: Record<string, string> = {
  title: "title",
  details: "details",
  distance_m: "distance",
  minutes: "time",
  intensity: "intensity",
  rpe: "RPE",
  target: "target",
  sport: "sport",
  status: "status",
  actual_distance_m: "actual distance",
  actual_minutes: "actual time",
  start_time: "start time",
  position: "order",
  focus: "focus",
  recovery: "recovery week",
  notes: "notes",
  name: "name",
  start_week: "first week",
  end_week: "last week",
  key_sessions: "key sessions",
  body: "text",
  kind: "kind",
  value: "value",
  note: "note",
  date: "date",
};
const LONG = new Set(["details", "notes", "body", "key_sessions", "focus", "note"]);

function show(key: string, v: unknown, sport: SportBucket): string {
  if (v === null || v === undefined || v === "") return "none";
  if (key === "date") return fmtPlanDay(String(v));
  if (key === "start_time") return String(v).slice(0, 5);
  if (key.endsWith("distance_m")) return fmtDistance(sport, Number(v));
  if (key.endsWith("minutes")) return fmtPlanMin(Number(v));
  if (typeof v === "boolean") return v ? "yes" : "no";
  return typeof v === "object" ? JSON.stringify(v) : String(v);
}

const SETTING_NAMES: Record<string, string> = {
  time_zone: "time zone",
  weight_kg: "weight",
  goal_sec: "goal time",
  threshold_hr_bike: "bike threshold heart rate",
  threshold_hr_run: "run threshold heart rate",
  aero_bars_from: "aero bars on the bike from",
  reference: "standing notes",
};

export function describeChange(c: PlanChange): string {
  const row = c.after ?? c.before ?? {};
  const sport = (SPORTS as readonly unknown[]).includes(row.sport) ? (row.sport as SportBucket) : "run";
  const subject =
    c.entity === "item"
      ? `"${row.title}" on ${fmtPlanDay(String((c.action === "edited" ? c.before : row)?.date))}`
      : c.entity === "week"
        ? `week ${c.entityId}`
        : c.entity === "block"
          ? `the ${row.name} block`
          : c.entity === "note"
            ? `a ${row.kind === "briefing" ? "briefing" : "note"} on ${fmtPlanDay(String(row.date))}`
            : c.entity === "benchmark"
              ? `a test result from ${fmtPlanDay(String(row.date))}`
              : (SETTING_NAMES[c.entityId] ?? c.entityId);
  if (c.action === "added") return `Added ${subject}`;
  if (c.action === "removed") return `Removed ${subject}`;
  if (c.action === "restored") return `Put back ${subject}`;
  const before = c.before ?? {};
  const keys = Object.keys(LABEL).filter((k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(row[k] ?? null));
  // Said in words: Strava's ids mean nothing to a reader.
  const relinked = ["strava_picked", "strava_removed"].some((k) => JSON.stringify(before[k] ?? []) !== JSON.stringify(row[k] ?? []));
  if (relinked && keys.length === 0) return `Changed the Strava activities linked to ${subject}`;
  if (c.entity === "setting" || keys.length === 0) return `Changed ${subject}`;
  const parts = keys.map((k) => (LONG.has(k) ? `${LABEL[k]} rewritten` : `${LABEL[k]} from ${show(k, before[k], sport)} to ${show(k, row[k], sport)}`));
  if (relinked) parts.push("Strava activities relinked");
  return `Changed ${subject}: ${parts.join(", ")}`;
}
