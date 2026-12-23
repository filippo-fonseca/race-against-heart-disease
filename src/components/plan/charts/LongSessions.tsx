import { fmtDistance, fmtPlanMin } from "@/lib/plan/describe";
import { ENDURANCE, type Analysis, type Endurance } from "@/lib/plan/metrics";
import { ChartFrame, sportFill } from "../../training/charts/frame";
import { SportPill } from "../../training/SportPill";
import { tipProps } from "../../training/tips";
import { DoneKey, LEFT, RIGHT, W, WeekLabels, weekTitle } from "./axis";

const ROW = 40;
const PAD = 4;
const H = ROW * 3 + 14;

const fmt = (s: Endurance, v: number) => (s === "bike" ? fmtPlanMin(v) : fmtDistance(s, v));

/** The biggest swim, ride and run of each week. Three rows with their own scales, since metres, hours and km do not compare. */
export function LongSessions({ a }: { a: Analysis }) {
  const pitch = (W - RIGHT - LEFT) / a.weeks.length;
  return (
    <ChartFrame
      title="Longest per week"
      meta={`week ${a.week}: ${fmt("run", a.weeks[a.week - 1].longest.run.planned)} run`}
      label="Longest swim, ride and run of each week"
      summary={`The biggest single day in each sport per week, planned and done. ${ENDURANCE.map((s) => `${s} peaks at ${fmt(s, Math.max(...a.weeks.map((w) => w.longest[s].planned)))}`).join(", ")}.`}
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full">
        {ENDURANCE.map((s, row) => {
          const base = (row + 1) * ROW - PAD;
          const max = Math.max(1, ...a.weeks.map((w) => Math.max(w.longest[s].planned, w.longest[s].done)));
          const h = (v: number) => (v / max) * (ROW - PAD * 2 - 4);
          return (
            <g key={s}>
              {a.weeks.map((w, i) => {
                const { planned, done } = w.longest[s];
                const x = LEFT + i * pitch;
                return (
                  <g key={w.week}>
                    <rect x={x + pitch * 0.14} y={base - h(planned)} width={pitch * 0.72} height={h(planned)} fill={sportFill[s]} fillOpacity={0.28} />
                    <rect x={x + pitch * 0.3} y={base - h(done)} width={pitch * 0.4} height={h(done)} fill={sportFill[s]} />
                  </g>
                );
              })}
              <line x1={LEFT} x2={W - RIGHT} y1={base} y2={base} stroke="var(--ink)" strokeOpacity={0.5} strokeWidth={1} shapeRendering="crispEdges" />
              <text x={0} y={base - 1} fontSize={8}>
                {s === "swim" ? "S" : s === "bike" ? "B" : "R"}
              </text>
            </g>
          );
        })}
        <WeekLabels x={(w) => LEFT + (w - 0.5) * pitch} y={H - 3} />
        {a.weeks.map((w, i) => (
          <g
            key={w.week}
            {...tipProps({
              title: weekTitle(w.week, w.weekStart),
              rows: ENDURANCE.map((s) => ({
                sport: s,
                value: w.week > a.week ? fmt(s, w.longest[s].planned) : `${fmt(s, w.longest[s].done)} of ${fmt(s, w.longest[s].planned)}`,
              })),
            })}
          >
            <rect className="tip-hit tip-band" x={LEFT + i * pitch} y={0} width={pitch} height={ROW * 3} />
          </g>
        ))}
      </svg>
      <ul className="mt-3 space-y-1.5">
        {ENDURANCE.map((s) => (
          <li key={s} className="flex items-center gap-2">
            <SportPill sport={s} />
            <span className="num text-[0.8rem] text-ink">
              {fmt(s, Math.max(...a.weeks.map((w) => w.longest[s].done)))}
              <span className="text-ink-soft"> so far, plan peaks at {fmt(s, Math.max(...a.weeks.slice(0, -1).map((w) => w.longest[s].planned)))}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-2">
        <DoneKey />
      </div>
    </ChartFrame>
  );
}
