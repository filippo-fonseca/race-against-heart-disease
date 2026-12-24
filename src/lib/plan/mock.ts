import { TRAINING_START, TRAINING_WEEKS, addDays, weekStartFor } from "../training/dates";
import { MOCK_TODAY, mockActivities } from "../training/mock";
import type { SportBucket } from "../training/types";
import type { Plan, PlanChange, PlanItem } from "./types";

/**
 * Made-up plan for `/plan?demo=1` outside production and for tests. This
 * repository is public: the real plan lives only in the database, so nothing
 * here is copied from it.
 */

/** [weekday, sport, title, size, intensity]; size is metres for swims and runs, minutes for rides and lifts. */
const RHYTHM: [number, SportBucket, string, number, PlanItem["intensity"]][] = [
  [0, "strength", "Upper body", 40, "easy"],
  [1, "swim", "Drills and 100s", 1200, "easy"],
  [1, "bike", "Easy spin", 45, "easy"],
  [2, "run", "Tempo run", 7000, "quality"],
  [2, "strength", "Core and hips", 30, "easy"],
  [3, "swim", "Steady swim", 1500, "easy"],
  [4, "bike", "Threshold ride", 50, "quality"],
  [4, "strength", "Lower body", 45, "easy"],
  [5, "bike", "Long ride", 90, "easy"],
  [6, "run", "Long run", 10000, "easy"],
  [6, "swim", "Easy swim", 1000, "easy"],
];

const SCALE = (week: number) => (week >= 21 ? 0.6 : week % 4 === 0 ? 0.7 : 0.85 + week * 0.035);

export function mockPlan(): Plan {
  const items: PlanItem[] = [];
  for (let week = 1; week <= TRAINING_WEEKS; week++) {
    const seen = new Map<number, number>();
    for (const [day, sport, title, size, intensity] of RHYTHM) {
      const k = SCALE(week);
      const position = seen.get(day) ?? 0;
      seen.set(day, position + 1);
      const metres = sport === "swim" || sport === "run";
      const distanceM = metres ? Math.round((size * k) / 100) * 100 : sport === "bike" ? Math.round((size * k * 28) / 60) * 1000 : null;
      const minutes = sport === "strength" ? size : sport === "bike" ? Math.round(size * k) : Math.round((distanceM! / 100) * (sport === "swim" ? 3.1 : 0.5));
      items.push({
        id: `demo-${week}-${day}-${position}`,
        date: addDays(weekStartFor(week), day),
        position,
        // Weekend mornings are set; the rest falls to his usual hours.
        startTime: day === 5 ? "08:00" : null,
        sport,
        title,
        details: intensity === "quality" ? "10 min easy\n3 x 8 min steady, 3 min easy between\nEasy to finish" : "Relaxed all the way",
        distanceM,
        minutes,
        intensity,
        rpe: intensity === "quality" ? "6-7" : "3-4",
        target: sport === "run" ? "5:00-5:30/km" : sport === "bike" ? "140-180 W" : null,
        status: null,
        actualDistanceM: null,
        actualMinutes: null,
        stravaPicked: [],
        stravaRemoved: [],
        version: 1,
      });
    }
  }
  const block = (id: string, name: string, startWeek: number, endWeek: number, focus: string) => ({ id, name, startWeek, endWeek, focus, keySessions: "Example key sessions.", version: 1 });
  return {
    items,
    weeks: Array.from({ length: TRAINING_WEEKS }, (_, i) => ({ week: i + 1, focus: (i + 1) % 4 === 0 ? "Recovery" : `Example focus ${i + 1}`, recovery: (i + 1) % 4 === 0, notes: null, version: 1 })),
    blocks: [
      block("a", "Base", 1, 4, "Easy volume"),
      block("b", "Build", 5, 8, "Longer rides"),
      block("c", "Threshold", 9, 12, "Sustained efforts"),
      block("d", "Race prep", 13, 16, "Race-pace blocks"),
      block("e", "Peak", 17, 20, "Biggest weeks"),
      block("f", "Taper", 21, 22, "Freshen up"),
    ],
    notes: [
      { id: "demo-note", date: addDays(MOCK_TODAY, -1), kind: "briefing", body: "Example briefing. Two sessions done, both easy.\n\nWeek so far: on track.", by: "Claude", createdAt: `${MOCK_TODAY}T03:00:00Z`, version: 1 },
    ],
    benchmarks: [
      { id: "t1", date: addDays(TRAINING_START, 31), kind: "ftp_w", value: 200, note: "Example test", version: 1 },
      { id: "t2", date: addDays(TRAINING_START, 31), kind: "run_5k_sec", value: 1290, note: null, version: 1 },
      { id: "t3", date: addDays(TRAINING_START, 31), kind: "swim_100_sec", value: 120, note: null, version: 1 },
    ],
    settings: { timeZone: "America/New_York", weightKg: 72, goalSec: 5.75 * 3600, thresholdHrBike: 170, thresholdHrRun: 175, aeroBarsFrom: "2027-01-17", reference: "Example standing note.",
      name: "Example Athlete", birthDate: "2000-05-14", home: "Example City", heightCm: 178, restingHr: 52, maxHr: null,
      health: "", gear: "Example road bike\nExample running shoes", fuel: "", about: "" },
  };
}

export function demoSource() {
  const plan = mockPlan();
  const changes: PlanChange[] = [
    {
      id: 1,
      at: `${MOCK_TODAY}T09:00:00Z`,
      by: "Claude",
      via: "mcp",
      entity: "item",
      entityId: "demo-6-2-0",
      action: "edited",
      before: { title: "Tempo run", date: MOCK_TODAY, sport: "run", distance_m: 8000, minutes: 40 },
      after: { title: "Tempo run", date: MOCK_TODAY, sport: "run", distance_m: 7000, minutes: 35 },
    },
  ];
  return { plan, activities: mockActivities(), changes, today: MOCK_TODAY, stravaError: null };
}
