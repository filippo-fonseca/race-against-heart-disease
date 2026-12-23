/**
 * View-model builders. Pure functions from the contract types in
 * src/lib/training/types.ts to the shapes the charts and the feed render.
 * Everything is retroactive: built only from logged Strava activities.
 */

import { SPORTS, type Activity, type SportBucket, type WeeklyTotals } from "@/lib/training/types";
import { TRAINING_WEEKS, weekNumber, weekStartFor } from "@/lib/training/dates";

/** One week of the window with its logged time per sport. */
export interface WeekSlot {
  week: number;
  weekStart: string;
  bySportSec: Record<SportBucket, number>;
  totalSec: number;
}

function zeroBySport(): Record<SportBucket, number> {
  return { swim: 0, bike: 0, run: 0, strength: 0 };
}

/** Every week of the window (1 to 22), filled from `weekly`. Weeks with nothing are zero. */
export function buildWeekSlots(weekly: WeeklyTotals[]): WeekSlot[] {
  const slots: WeekSlot[] = [];
  for (let w = 1; w <= TRAINING_WEEKS; w++) {
    const weekStart = weekStartFor(w);
    const bySportSec = zeroBySport();
    let totalSec = 0;
    for (const t of weekly) {
      if (t.weekStart !== weekStart) continue;
      for (const s of SPORTS) bySportSec[s] += t.bySport[s].timeSec;
      totalSec += t.totalTimeSec;
    }
    slots.push({ week: w, weekStart, bySportSec, totalSec });
  }
  return slots;
}

/** Minutes trained per calendar day. */
export function minutesByDate(activities: Activity[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const a of activities) out.set(a.date, (out.get(a.date) ?? 0) + a.movingTimeSec / 60);
  return out;
}

/** One day of the feed: its activities, newest first. */
export interface FeedDay {
  date: string;
  activities: Activity[];
}

/** One week of the feed. Only days with activities appear; empty weeks are left out. */
export interface FeedWeek {
  week: number;
  weekStart: string;
  days: FeedDay[];
  totalSec: number;
}

/** Group activities into weeks and days, newest first at every level. */
export function buildFeed(activities: Activity[]): FeedWeek[] {
  const weeks = new Map<number, FeedWeek>();
  const days = new Map<string, FeedDay>();
  const sorted = activities.slice().sort((a, b) => b.startLocal.localeCompare(a.startLocal));
  for (const a of sorted) {
    const w = weekNumber(a.date);
    let week = weeks.get(w);
    if (!week) {
      week = { week: w, weekStart: weekStartFor(w), days: [], totalSec: 0 };
      weeks.set(w, week);
    }
    let day = days.get(a.date);
    if (!day) {
      day = { date: a.date, activities: [] };
      days.set(a.date, day);
      week.days.push(day);
    }
    day.activities.push(a);
    week.totalSec += a.movingTimeSec;
  }
  for (const week of weeks.values()) week.days.sort((a, b) => b.date.localeCompare(a.date));
  return [...weeks.values()].sort((a, b) => b.week - a.week);
}

/* ------------------------------------------------------------------ */
/* Feed pagination                                                     */
/* ------------------------------------------------------------------ */

/** Weeks of the feed rendered per page (all but the newest closed); "Show earlier weeks" adds this many more. */
export const FEED_PAGE_WEEKS = 8;

/**
 * How many feed weeks to render for a `?weeks=` value: at least one page,
 * at most every week with activities. Garbage falls back to one page.
 */
export function feedWeeksShown(param: string | undefined, available: number): number {
  const n = Number.parseInt(param ?? "", 10);
  const wanted = Number.isFinite(n) && n > 0 ? n : FEED_PAGE_WEEKS;
  return Math.max(0, Math.min(Math.max(wanted, FEED_PAGE_WEEKS), available));
}

/**
 * Where each trained day links from the calendar: its card in the feed. A day
 * in a week that is not rendered yet links to a page that renders enough weeks
 * to include it, so the anchor always exists. `hrefFor(n)` builds the query
 * for n weeks (keeping any other params).
 */
export function dayLinks(weeks: FeedWeek[], shown: number, hrefFor: (weeks: number) => string): Map<string, string> {
  const out = new Map<string, string>();
  weeks.forEach((w, i) => {
    const needed = Math.max(shown, i + 1);
    for (const d of w.days) out.set(d.date, `${hrefFor(needed)}#${dayAnchor(d.date)}`);
  });
  return out;
}

/** The feed element id for a day: "day-2026-11-08". */
export function dayAnchor(date: string): string {
  return `day-${date}`;
}

/** One bar of the heart-rate histogram. */
export interface HrBin {
  lo: number;
  minutes: number;
  sessions: number;
}

/**
 * Avg-HR histogram weighted by moving minutes. Bins are [lo, lo + step); the
 * first and last also take anything below or above the scale.
 */
export function hrBins(activities: Activity[], lo = 90, hi = 190, step = 10): HrBin[] {
  const bins = Array.from({ length: (hi - lo) / step }, (_, i) => ({ lo: lo + i * step, minutes: 0, sessions: 0 }));
  for (const a of activities) {
    if (a.avgHr == null) continue;
    const idx = Math.min(bins.length - 1, Math.max(0, Math.floor((a.avgHr - lo) / step)));
    bins[idx].minutes += a.movingTimeSec / 60;
    bins[idx].sessions += 1;
  }
  return bins;
}
