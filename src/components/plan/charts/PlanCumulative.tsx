import { RACE_DAY, TRAINING_START, daysBetween, eachDay } from "@/lib/training/dates";
import { ENDURANCE, type Analysis, type Endurance } from "@/lib/plan/metrics";
import { fmtDistance } from "@/lib/plan/describe";
import type { PlanItem } from "@/lib/plan/types";
import { ChartFrame, sportFill } from "../../training/charts/frame";
import { fmtDay, fmtHM } from "../../training/format";
import { SportTag } from "../app/icons";
import { tipProps } from "../../training/tips";
import { BOTTOM, GridLine, LEFT, RIGHT, TOP, W, linePath, ticksTo } from "./axis";

const H = 134;

/** Hours piled up per sport: done to today, then what the plan adds to race day. */
export function PlanCumulative({ items, a }: { items: PlanItem[]; a: Analysis }) {
  const days = eachDay(TRAINING_START, RACE_DAY);
  const last = days.length - 1;
  const todayIdx = Math.max(0, Math.min(last, daysBetween(TRAINING_START, a.today)));
  const planned = new Map<string, { min: number; m: number }>();
  for (const it of items) {
    if (it.status === "skipped") continue;
    const k = `${it.date}|${it.sport}`;
    const p = planned.get(k) ?? { min: 0, m: 0 };
    planned.set(k, { min: p.min + (it.minutes ?? 0), m: p.m + (it.distanceM ?? 0) });
  }
  const run = (s: Endurance) => {
    let min = 0;
    let m = 0;
    return days.map((date, i) => {
      const done = a.done.get(date)?.[s];
      const p = planned.get(`${date}|${s}`);
      // Today counts as done once something is logged, as planned until then.
      const add = i < todayIdx || (i === todayIdx && (done?.min ?? 0) > 0) ? done : p;
      min += add?.min ?? 0;
      m += add?.m ?? 0;
      return { min, m };
    });
  };
  const series = { swim: run("swim"), bike: run("bike"), run: run("run") };
  const y1 = H - BOTTOM;
  const ticks = ticksTo(Math.max(4, ...ENDURANCE.map((s) => series[s][last].min / 60)), [5, 10, 20, 25, 50]);
  const max = ticks[ticks.length - 1];
  const x = (i: number) => LEFT + (i / last) * (W - RIGHT - LEFT);
  const y = (min: number) => y1 - (min / 60 / max) * (y1 - TOP);
  const pts = (s: Endurance, from: number, to: number) => series[s].slice(from, to + 1).map((v, i): [number, number] => [x(from + i), y(v.min)]);
  const totalAt = (i: number) => ENDURANCE.reduce((n, s) => n + series[s][i].min, 0);

  return (
    <ChartFrame
      title="Cumulative hours"
      meta={`${Math.round(totalAt(last) / 60)} h by race day`}
      label="Cumulative hours per sport, done and planned"
      summary={`Hours per sport piling up to race day. Solid lines are done, dashed lines follow the plan. ${ENDURANCE.map((s) => `${s}: ${fmtHM(series[s][last].min * 60)}`).join(", ")} by race day.`}
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full">
        {ticks.map((t) => (
          <GridLine key={t} y={y(t * 60)} label={`${t}h`} />
        ))}
        <line x1={x(todayIdx)} x2={x(todayIdx)} y1={TOP} y2={y1} stroke="var(--ink)" strokeOpacity={0.25} strokeWidth={1} />
        {ENDURANCE.map((s) => (
          <g key={s} fill="none" stroke={sportFill[s]} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            <path d={linePath(pts(s, 0, todayIdx))} />
            <path d={linePath(pts(s, todayIdx, last))} strokeDasharray="3 3" strokeOpacity={0.75} />
          </g>
        ))}
        {ENDURANCE.map((s) => (
          <circle key={s} cx={x(todayIdx)} cy={y(series[s][todayIdx].min)} r={2} fill={sportFill[s]} />
        ))}
        <line x1={LEFT} x2={W - RIGHT} y1={y1} y2={y1} stroke="var(--ink)" strokeWidth={1} shapeRendering="crispEdges" />
        <text x={LEFT} y={H - 3} fontSize={8}>
          NOV 2
        </text>
        <text x={W - RIGHT} y={H - 3} fontSize={8} textAnchor="end">
          APR 4
        </text>
        {days.map((date, i) => (
          <g
            key={date}
            {...tipProps({
              title: fmtDay(date),
              value: `${fmtHM(totalAt(i) * 60)} ${i > todayIdx ? "by then" : "done"}`,
              rows: ENDURANCE.map((s) => ({ sport: s, value: fmtHM(series[s][i].min * 60) })),
              note: i > todayIdx ? "If the plan is followed from here." : undefined,
            })}
          >
            <rect className="tip-hit" x={x(i - 0.5)} y={TOP} width={x(1) - x(0)} height={y1 - TOP} />
            <line className="tip-guide" x1={x(i)} x2={x(i)} y1={TOP} y2={y1} stroke="var(--ink)" strokeWidth={1} />
          </g>
        ))}
      </svg>
      <ul className="mt-3 space-y-1.5">
        {ENDURANCE.map((s) => (
          <li key={s} className="flex items-center gap-2">
            <SportTag sport={s} />
            <span className="num text-[0.8rem] text-ink">
              {fmtHM(series[s][todayIdx].min * 60)}
              <span className="text-ink-soft">
                {" "}
                now, {fmtHM(series[s][last].min * 60)}
                {s === "bike" ? "" : ` and ${fmtDistance("run", series[s][last].m)}`} by Apr 4
              </span>
            </span>
          </li>
        ))}
      </ul>
    </ChartFrame>
  );
}
