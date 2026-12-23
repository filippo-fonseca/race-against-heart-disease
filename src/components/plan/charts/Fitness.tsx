import { TRAINING_START, daysBetween } from "@/lib/training/dates";
import { FITNESS_DAYS, type Analysis } from "@/lib/plan/metrics";
import { ChartFrame } from "../../training/charts/frame";
import { fmtDay } from "../../training/format";
import { tipProps } from "../../training/tips";
import { BOTTOM, GridLine, LEFT, RIGHT, TOP, W, linePath, ticksTo } from "./axis";

const H = 124;

/** Estimated fitness: a rolling average of training load, done and then as planned. */
export function Fitness({ a }: { a: Analysis }) {
  const f = a.fitness;
  const last = f.length - 1;
  const now = Math.max(0, Math.min(last, daysBetween(TRAINING_START, a.today)));
  const y1 = H - BOTTOM;
  const ticks = ticksTo(Math.max(20, ...f.map((d) => d.total)), [10, 20, 25, 50]);
  const max = ticks[ticks.length - 1];
  const x = (i: number) => LEFT + (i / last) * (W - RIGHT - LEFT);
  const y = (v: number) => y1 - (v / max) * (y1 - TOP);
  const pts = (from: number, to: number) => f.slice(from, to + 1).map((d, i): [number, number] => [x(from + i), y(d.total)]);
  const peak = f.reduce((best, d, i) => (d.total > f[best].total ? i : best), 0);

  return (
    <ChartFrame
      title="Est. fitness"
      meta={`${Math.round(f[now].total)} now, ${Math.round(f[last].total)} at race`}
      className="ember"
      label="Estimated fitness to race day"
      summary={`Estimated fitness, a ${FITNESS_DAYS}-day average of training load: ${Math.round(f[now].total)} now, peaking at ${Math.round(f[peak].total)} on ${fmtDay(f[peak].date)} if the plan is followed.`}
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full">
        {ticks.map((t) => (
          <GridLine key={t} y={y(t)} label={String(t)} />
        ))}
        <path className="glow-line" d={linePath(pts(0, now))} fill="none" stroke="var(--red)" strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" />
        <path d={linePath(pts(now, last))} fill="none" stroke="var(--red)" strokeWidth={2} strokeDasharray="3 3" strokeOpacity={0.7} />
        <circle cx={x(now)} cy={y(f[now].total)} r={7} fill="var(--red)" fillOpacity={0.2} />
        <circle cx={x(now)} cy={y(f[now].total)} r={3} fill="var(--red)" stroke="var(--paper)" strokeWidth={1.5} />
        <line x1={LEFT} x2={W - RIGHT} y1={y1} y2={y1} stroke="var(--ink)" strokeWidth={1} shapeRendering="crispEdges" />
        <text x={LEFT} y={H - 3} fontSize={8}>
          NOV 2
        </text>
        <text x={W - RIGHT} y={H - 3} fontSize={8} textAnchor="end">
          APR 4
        </text>
        {f.map((d, i) => (
          <g key={d.date} {...tipProps({ title: fmtDay(d.date), value: `${Math.round(d.total)} ${i > now ? "expected" : "points"}`, note: i > now ? "If the plan is followed." : undefined })}>
            <rect className="tip-hit" x={x(i - 0.5)} y={TOP} width={x(1) - x(0)} height={y1 - TOP} />
            <line className="tip-guide" x1={x(i)} x2={x(i)} y1={TOP} y2={y1} stroke="var(--ink)" strokeWidth={1} />
          </g>
        ))}
      </svg>
      <p className="mt-2 text-[0.88rem] leading-snug text-ink-soft">
        A {FITNESS_DAYS}-day average of load. Load is time weighted by heart rate for what you did, and by planned intensity for what is ahead. Lifting is left out.
      </p>
    </ChartFrame>
  );
}
