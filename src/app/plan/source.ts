import "server-only";
import { requireAdmin } from "@/lib/admin/auth";
import { listChanges, loadPlan } from "@/lib/plan/store";
import type { Plan, PlanChange } from "@/lib/plan/types";
import { todayISO } from "@/lib/training/dates";
import { loadTraining } from "@/lib/training/load";
import type { Activity } from "@/lib/training/types";

export interface Source {
  plan: Plan;
  activities: Activity[];
  changes: PlanChange[];
  today: string;
  stravaError: string | null;
}

/** Everything the private pages read, after checking the session; made-up data for the demo. */
export async function loadSource(demo: boolean): Promise<Source> {
  if (demo) {
    const { demoSource } = await import("@/lib/plan/mock");
    return demoSource();
  }
  await requireAdmin("/plan/login");
  const [plan, training, changes] = await Promise.all([loadPlan(), loadTraining(), listChanges({ limit: 100 })]);
  return { plan, activities: training.activities, changes, today: todayISO(plan.settings.timeZone), stravaError: training.error };
}
