import { addDays, eachDay, weekStartFor } from "@/lib/training/dates";
import { itemState, type Analysis } from "@/lib/plan/metrics";
import type { Recorded } from "@/lib/plan/schedule";
import type { PlanItem } from "@/lib/plan/types";
import type { ItemView } from "./ItemCard";

/** One day's sessions with what became of them and the activities behind each. */
export function dayViews(items: PlanItem[], a: Pick<Analysis, "links" | "today">, acts: Recorded[], date: string): ItemView[] {
  const day = items.filter((i) => i.date === date).sort((x, y) => x.position - y.position);
  return day.map((item, i) => {
    const ids = a.links.get(item.id) ?? [];
    return {
      item,
      state: itemState(item, a.links, a.today),
      linked: acts.filter((x) => ids.includes(x.id)),
      today: a.today,
      first: i === 0,
      last: i === day.length - 1,
    };
  });
}

export const weekDates = (week: number) => eachDay(weekStartFor(week), addDays(weekStartFor(week), 6));
