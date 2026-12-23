import { ENDURANCE, type Analysis } from "@/lib/plan/metrics";
import { ChartFrame, sportFill } from "../../training/charts/frame";
import { fmtHM } from "../../training/format";
import { SportPill } from "../../training/SportPill";
import { tipProps } from "../../training/tips";
import { BOTTOM, DoneKey, GridLine, LEFT, RIGHT, TOP, W, WeekLabels, ticksTo, weekTitle } from "./axis";

const H = 134;

/** Swim, bike and run hours per week: the plan as a faded bar, what got done as a solid one inside it. */
export function PlanHours({ a, selected }: { a: Analysis; selected: number }) {
  const y1 = H - BOTTOM;
  const pitch = (W - RIGHT - LEFT) / a.weeks.length;
  const ticks = ticksTo(Math.max(4, ...a.weeks.map((w) => Math.max(w.plannedMin, w.doneMin) / 60)), [2, 3, 5]);
  const max = ticks[ticks.length - 1];
  const y = (min: number) => y1 - (min / 60 / max) * (y1 - TOP);
  const peak = a.weeks.reduce((best, w) => (w.plannedMin > best.plannedMin ? w : best));

  return (
    <ChartFrame
      title="Hours per week"
      meta={`peak ${fmtHM(peak.plannedMin * 60)}, wk ${peak.week}`}
      label="Planned and done hours per week"
      summary={`Swim, bike and run hours for each of the ${a.weeks.length} weeks, planned against done. Lifting is not counted. The biggest week is week ${peak.week} at ${fmtHM(peak.plannedMin * 60)}.`}
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full">
        {ticks.map((t) => (
          <GridLine key={t} y={y(t * 60)} label={`${t}h`} />
        ))}
        {a.weeks.map((w, i) => {
          const x = LEFT + i * pitch;
          const stack = (of: "planned" | "done", width: number, opacity: number) => {
            let acc = 0;
            return ENDURANCE.map((s) => {
              const min = w[of][s].min;
              if (min <= 0) return null;
              const top = y(acc + min);
              const h = y(acc) - top;
              acc += min;
              return <rect key={of + s} x={x + (pitch - width) / 2} y={top} width={width} height={Math.max(0.5, h - 0.6)} fill={sportFill[s]} fillOpacity={opacity} />;
            });
          };
          const now = w.week === a.week;
          return (
            <g
              key={w.week}
              {...tipProps({
                title: weekTitle(w.week, w.weekStart),
                value: w.week > a.week ? `${fmtHM(w.plannedMin * 60)} planned` : `${fmtHM(w.doneMin * 60)} of ${fmtHM(w.plannedMin * 60)}`,
                rows: ENDURANCE.map((s) => ({ sport: s, value: w.week > a.week ? fmtHM(w.planned[s].min * 60) : `${fmtHM(w.done[s].min * 60)} of ${fmtHM(w.planned[s].min * 60)}` })),
                note: now ? "This week, so far." : undefined,
              })}
            >
              <rect className="tip-hit tip-band" x={x} y={TOP} width={pitch} height={y1 - TOP} />
              {w.week === selected ? <rect x={x} y={TOP} width={pitch} height={y1 - TOP} fill="var(--ink)" fillOpacity={0.05} /> : null}
              {stack("planned", pitch * 0.72, 0.28)}
              {stack("done", pitch * 0.4, 1)}
            </g>
          );
        })}
        <line x1={LEFT} x2={W - RIGHT} y1={y1} y2={y1} stroke="var(--ink)" strokeWidth={1} shapeRendering="crispEdges" />
        <WeekLabels x={(w) => LEFT + (w - 0.5) * pitch} y={H - 3} />
      </svg>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <span className="flex gap-1.5">
          {ENDURANCE.map((s) => (
            <SportPill key={s} sport={s} />
          ))}
        </span>
        <DoneKey />
      </div>
    </ChartFrame>
  );
}
