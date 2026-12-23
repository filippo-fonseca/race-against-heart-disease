import type { SportBucket } from "@/lib/training/types";
import { SPORTS } from "@/lib/training/types";
import { fmtHM } from "./format";

/** What a chart mark says on hover. Server-rendered into `data-tip`, drawn by ChartTips. */
export interface Tip {
  title: string;
  /** The headline figure, e.g. "6h 12m". */
  value?: string;
  /** Time per sport, in stack order. */
  rows?: { sport: SportBucket; value: string }[];
  note?: string;
  /** Extra line for the week the ScrollSpy has in view, keyed by week number. */
  weekNotes?: Record<string, string>;
}

/** Spread onto the element that should open the tip. */
export function tipProps(tip: Tip): { "data-tip": string } {
  return { "data-tip": JSON.stringify(tip) };
}

/** One row per sport with any time logged. */
export function sportRows(timeSec: Record<SportBucket, number>): Tip["rows"] {
  return SPORTS.filter((s) => timeSec[s] > 0).map((s) => ({ sport: s, value: fmtHM(timeSec[s]) }));
}
