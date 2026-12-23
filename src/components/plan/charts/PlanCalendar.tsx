import { RACE_DAY, TRAINING_START, TRAINING_WEEKS, addDays, dayNumber, weekNumber } from "@/lib/training/dates";
import { SPORTS } from "@/lib/training/types";
import type { Analysis } from "@/lib/plan/metrics";
import type { PlanItem } from "@/lib/plan/types";
import { ChartFrame } from "../../training/charts/frame";
import { fmtDay, fmtHM, fmtMonth } from "../../training/format";
import { sportRows, tipProps, type Tip } from "../../training/tips";

const CELL = 11;
const GAP = 3;
const PITCH = CELL + GAP;
const LEFT = 16;
const TOP = 13;
const DOW = ["M", "", "W", "", "F", "", "S"];

const shade = (min: number) => 0.18 + 0.82 * Math.min(1, min / 180);

/** The public calendar with the future filled in: red for what got done, grey for what is planned. Lifts included. */
export function PlanCalendar({ items, a, hrefFor }: { items: PlanItem[]; a: Analysis; hrefFor: (week: number) => string }) {
  const width = LEFT + TRAINING_WEEKS * PITCH;
  const height = TOP + 7 * PITCH + 4;
  const planned = new Map<string, PlanItem[]>();
  for (const it of items) planned.set(it.date, [...(planned.get(it.date) ?? []), it]);

  const cells = Array.from({ length: TRAINING_WEEKS * 7 }, (_, i) => {
    const date = addDays(TRAINING_START, i);
    const d = a.done.get(date);
    const doneMin = d ? SPORTS.reduce((n, s) => n + d[s].min, 0) : 0;
    const its = planned.get(date) ?? [];
    return { date, x: LEFT + Math.floor(i / 7) * PITCH, y: TOP + (i % 7) * PITCH, doneMin, its, planMin: its.reduce((n, it) => n + (it.minutes ?? 0), 0) };
  });
  const months = cells.filter((c, i) => i % 7 === 0 && (i === 0 || fmtMonth(c.date) !== fmtMonth(cells[i - 7].date)));
  const past = cells.filter((c) => c.date < a.today && c.its.length > 0);

  const tip = (c: (typeof cells)[number]): Tip => {
    const title = `Day ${dayNumber(c.date)} · ${fmtDay(c.date)}`;
    const d = a.done.get(c.date);
    const plan = c.its.length ? `Planned: ${c.its.map((i) => i.title).join(", ")}.` : "Rest day.";
    if (d && c.doneMin > 0) {
      return {
        title,
        value: fmtHM(c.doneMin * 60),
        rows: sportRows({ swim: d.swim.min * 60, bike: d.bike.min * 60, run: d.run.min * 60, strength: d.strength.min * 60 }),
        note: plan,
      };
    }
    return { title, value: c.planMin && c.date >= a.today ? `${fmtHM(c.planMin * 60)} planned` : undefined, note: c.date === RACE_DAY ? "Race day." : plan };
  };

  return (
    <ChartFrame
      title="Calendar"
      meta={`${past.filter((c) => c.doneMin > 0).length} / ${past.length} planned days`}
      label="Calendar of training done and planned"
      summary="One square per day to race day. Red days were trained, darker for longer. Grey days are planned, darker for longer. Select a day to open its week."
    >
      <svg viewBox={`0 0 ${width} ${height}`} className="block w-full" shapeRendering="crispEdges">
        {months.map((m) => (
          <text key={m.date} x={m.x} y={8} fontSize={8}>
            {fmtMonth(m.date).toUpperCase()}
          </text>
        ))}
        {DOW.map((l, i) =>
          l ? (
            <text key={i} x={0} y={TOP + i * PITCH + CELL - 2} fontSize={8}>
              {l}
            </text>
          ) : null,
        )}
        {cells.map((c) => {
          const isDone = c.doneMin > 0;
          const ahead = c.date >= a.today && c.planMin > 0;
          return (
            <a key={c.date} href={hrefFor(weekNumber(c.date))} className="cal-day" aria-label={fmtDay(c.date)} {...tipProps(tip(c))}>
              <rect
                className="cal-cell"
                x={c.x}
                y={c.y}
                width={CELL}
                height={CELL}
                fill={isDone ? "var(--red)" : ahead ? "var(--ink)" : "#ffffff"}
                fillOpacity={isDone ? shade(c.doneMin) : ahead ? 0.06 + 0.34 * Math.min(1, c.planMin / 240) : 1}
                stroke={c.date === RACE_DAY ? "var(--red)" : c.date === a.today ? "var(--ink)" : isDone || ahead ? "none" : "var(--rule)"}
                strokeWidth={1}
              />
              <rect className="tip-hit" x={c.x - GAP / 2} y={c.y - GAP / 2} width={PITCH} height={PITCH} />
            </a>
          );
        })}
      </svg>
      <div className="label mt-2 flex justify-between !tracking-[0.04em]">
        <span className="inline-flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-[7px] w-[7px] bg-red" /> done
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-[7px] w-[7px] bg-ink opacity-25" /> planned
          </span>
        </span>
        <span className="!text-red">Race day, Apr 4</span>
      </div>
    </ChartFrame>
  );
}
