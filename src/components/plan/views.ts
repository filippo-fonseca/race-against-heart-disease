import { addDays, eachDay, weekStartFor } from "@/lib/training/dates";
import { itemState, type Analysis } from "@/lib/plan/metrics";
import type { PlanItem } from "@/lib/plan/types";
import type { ItemView } from "./ItemCard";

/** One day's sessions with what became of them. The day's total per sport goes on its first session. */
export function dayViews(items: PlanItem[], a: Pick<Analysis, "done" | "today">, date: string): ItemView[] {
  const day = items.filter((i) => i.date === date).sort((x, y) => x.position - y.position);
  const seen = new Set<string>();
  return day.map((item, i) => {
    const state = itemState(item, a.done, a.today);
    const did = a.done.get(date)?.[item.sport];
    const firstOfSport = !seen.has(item.sport);
    seen.add(item.sport);
    return {
      item,
      state,
      done: state === "done" && firstOfSport && did && did.count > 0 ? { min: did.min, m: did.m } : null,
      today: a.today,
      first: i === 0,
      last: i === day.length - 1,
    };
  });
}

export const weekDates = (week: number) => eachDay(weekStartFor(week), addDays(weekStartFor(week), 6));
