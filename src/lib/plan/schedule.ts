import { TRAINING_DAYS, dayNumber } from "../training/dates";
import { SPORTS, bucketOf, type Activity, type ActivityTrace, type SportBucket } from "../training/types";
import type { Links } from "./links";
import type { PlanItem } from "./types";

/**
 * Where sessions sit in the day, for the week calendar. Pure. A recorded
 * session goes where Strava says it happened, a planned one at its set start
 * time, and one without a time at the hour he usually trains that sport.
 */

/** The little of an activity the plan page needs. */
export interface Recorded {
  id: string;
  sport: SportBucket;
  date: string;
  name: string;
  /** Minutes after midnight, local. */
  start: number;
  min: number;
  m: number;
  /** Average heart rate, when recorded. */
  hr: number | null;
  /** Route shape and graph, where they were loaded. */
  trace?: ActivityTrace | null;
}

const clockMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

export function recorded(activities: Activity[]): Recorded[] {
  return activities
    .filter((a) => a.movingTimeSec >= 60)
    .map((a) => ({ id: a.id, sport: bucketOf(a.sport), date: a.date, name: a.name, start: clockMin(a.startLocal.slice(11, 16)), min: a.movingTimeSec / 60, m: a.distanceM, hr: a.avgHr, trace: a.trace }))
    .sort((x, y) => x.date.localeCompare(y.date) || x.start - y.start);
}

export type UsualStart = Record<SportBucket, number>;
const DEFAULT_START = 8 * 60;
/** How many recent sessions of a sport make its usual hour. */
const RECENT = 15;

/** Median start of the last sessions of each sport, to the quarter hour. */
export function usualStart(acts: Recorded[]): UsualStart {
  const of = (sport: SportBucket) => {
    const starts = acts
      .filter((a) => a.sport === sport)
      .slice(-RECENT)
      .map((a) => a.start)
      .sort((x, y) => x - y);
    return starts.length ? Math.round(starts[Math.floor(starts.length / 2)] / 15) * 15 : DEFAULT_START;
  };
  return Object.fromEntries(SPORTS.map((s) => [s, of(s)])) as UsualStart;
}

export interface Slot {
  key: string;
  /** Null for something recorded that belongs to no session that day. */
  item: PlanItem | null;
  act: Recorded | null;
  /** Minutes after midnight. */
  start: number;
  min: number;
  /** Recorded by Strava, set by hand, or only his usual hour. */
  from: "strava" | "set" | "usual";
  /** Side-by-side place when sessions overlap. */
  lane: number;
  lanes: number;
}

/** Shorter sessions are drawn as if this long, so they stay readable and never cover the next. */
export const MIN_SHOWN = 30;
const shown = (min: number) => Math.max(MIN_SHOWN, min);
const DAY = 24 * 60;

/** One day laid out. `items` and `acts` are that day's only. A session done in several parts gets a slot for each. */
export function placeDay(items: PlanItem[], acts: Recorded[], usual: UsualStart, links: Links): Slot[] {
  const taken = new Set<string>();
  const slots: Omit<Slot, "lane" | "lanes">[] = [];
  const open: PlanItem[] = [];
  for (const item of [...items].sort((x, y) => x.position - y.position)) {
    // Links to another day's activity are drawn on that day.
    const own = acts.filter((a) => links.get(item.id)?.includes(a.id));
    if (own.length) {
      own.forEach((act, i) => slots.push({ key: i ? `${item.id}-${act.id}` : item.id, item, act, start: act.start, min: act.min, from: "strava" }));
      for (const act of own) taken.add(act.id);
    } else if (item.startTime) {
      slots.push({ key: item.id, item, act: null, start: clockMin(item.startTime), min: item.minutes ?? MIN_SHOWN, from: "set" });
    } else open.push(item);
  }
  for (const act of acts) if (!taken.has(act.id)) slots.push({ key: act.id, item: null, act, start: act.start, min: act.min, from: "strava" });

  // Untimed ones keep the day's order and step around whatever has a time.
  let cursor = 0;
  for (const item of open) {
    const min = item.minutes ?? MIN_SHOWN;
    let start = Math.max(usual[item.sport], Math.ceil(cursor / 15) * 15);
    for (let clash = true; clash; ) {
      const hit = slots.find((s) => s.start < start + shown(min) && start < s.start + shown(s.min));
      clash = hit !== undefined;
      if (hit) start = Math.ceil((hit.start + shown(hit.min)) / 15) * 15;
    }
    start = Math.min(start, DAY - shown(min));
    slots.push({ key: item.id, item, act: null, start, min, from: "usual" });
    cursor = start + shown(min);
  }
  return withLanes(slots);
}

function withLanes(slots: Omit<Slot, "lane" | "lanes">[]): Slot[] {
  const out: Slot[] = [];
  let group: Slot[] = [];
  let end = -1;
  const close = () => {
    const lanes = Math.max(0, ...group.map((s) => s.lane)) + 1;
    out.push(...group.map((s) => ({ ...s, lanes })));
    group = [];
  };
  for (const s of [...slots].sort((x, y) => x.start - y.start || y.min - x.min)) {
    if (s.start >= end) close();
    const busy = new Set(group.filter((g) => g.start + shown(g.min) > s.start).map((g) => g.lane));
    let lane = 0;
    while (busy.has(lane)) lane++;
    group.push({ ...s, lane, lanes: 1 });
    end = Math.max(group.length === 1 ? 0 : end, s.start + shown(s.min));
  }
  close();
  return out;
}

/** "7 AM", "5:30 PM" */
export function fmtTime(min: number): string {
  const m = Math.round(min);
  const h = Math.floor(m / 60) % 24;
  const r = m % 60;
  return `${h % 12 || 12}${r ? `:${String(r).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}

/** 450 to "07:30". */
export const toClock = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(Math.round(min % 60)).padStart(2, "0")}`;

/** How far through the training window today is, by days: race day is 100%. */
export function seasonProgress(today: string): { day: number; days: number; percent: number } {
  const day = Math.max(0, Math.min(TRAINING_DAYS, dayNumber(today)));
  return { day, days: TRAINING_DAYS, percent: Math.round((day / TRAINING_DAYS) * 100) };
}
