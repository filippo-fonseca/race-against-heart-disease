import { TRAINING_WEEKS } from "@/lib/training/dates";
import { RACE, type Analysis } from "@/lib/plan/metrics";
import { fmtRaceTime } from "@/lib/plan/describe";
import type { PlanSettings } from "@/lib/plan/types";
import { ChartFrame } from "../../training/charts/frame";
import { fmtDay } from "../../training/format";
import { SportPill } from "../../training/SportPill";
import { tipProps } from "../../training/tips";
import { BOTTOM, GridLine, RIGHT, TOP, W, WeekLabels, linePath } from "./axis";

const H = 134;
const X0 = 26;

/** Projected finish by week: how the race would go in that week's shape, with its range and the goal. */
export function RaceProjection({ a, settings }: { a: Analysis; settings: PlanSettings }) {
  const pts = a.race.flatMap((r) => (r.estimate ? [{ ...r, e: r.estimate }] : []));
  const race = a.raceDay;
  if (pts.length < 2 || !race) {
    return (
      <ChartFrame title="Projected finish" label="Projected finish" summary="Needs a bike, run and swim test result.">
        <p className="text-[0.95rem] text-ink-soft">Add a bike, run and swim test result to see this.</p>
      </ChartFrame>
    );
  }
  const y1 = H - BOTTOM;
  const step = 900;
  const lo = Math.floor(Math.min(settings.goalSec, ...pts.map((p) => p.e.lowSec)) / step) * step;
  const hi = Math.ceil(Math.max(settings.goalSec, ...pts.map((p) => p.e.highSec)) / step) * step;
  const pitch = (W - RIGHT - X0) / TRAINING_WEEKS;
  const x = (week: number) => X0 + (week - 0.5) * pitch;
  // Faster is lower, so progress reads as the line coming down to the goal and past it.
  const y = (sec: number) => TOP + ((hi - sec) / (hi - lo)) * (y1 - TOP);
  const ticks = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step).filter((_, i, all) => all.length <= 5 || i % 2 === 0);
  const at = (p: (typeof pts)[number], sec: number): [number, number] => [x(p.week), y(sec)];
  const band = `${linePath([...pts.map((p) => at(p, p.e.highSec)), ...pts.toReversed().map((p) => at(p, p.e.lowSec))])} Z`;
  const now = Math.max(0, pts.findLastIndex((p) => !p.projected));

  return (
    <ChartFrame
      title="Projected finish"
      meta={`~${fmtRaceTime(race.totalSec)} on Apr 4`}
      label="Projected race finish by week"
      summary={`An estimate, not a promise: about ${fmtRaceTime(race.totalSec)} on race day, between ${fmtRaceTime(race.lowSec)} and ${fmtRaceTime(race.highSec)}, if the plan is followed. The goal is ${fmtRaceTime(settings.goalSec)}.`}
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full">
        {ticks.map((t) => (
          <GridLine key={t} y={y(t)} label={fmtRaceTime(t)} x0={X0} />
        ))}
        <path d={band} fill="var(--red)" fillOpacity={0.1} />
        <line x1={X0} x2={W - RIGHT} y1={y(settings.goalSec)} y2={y(settings.goalSec)} stroke="var(--ink)" strokeWidth={1} />
        <text x={W - RIGHT} y={y(settings.goalSec) - 3} fontSize={8} textAnchor="end">
          GOAL {fmtRaceTime(settings.goalSec)}
        </text>
        <path d={linePath(pts.slice(0, now + 1).map((p) => at(p, p.e.totalSec)))} fill="none" stroke="var(--red)" strokeWidth={2} strokeLinejoin="round" />
        <path d={linePath(pts.slice(now).map((p) => at(p, p.e.totalSec)))} fill="none" stroke="var(--red)" strokeWidth={2} strokeDasharray="3 3" strokeOpacity={0.7} />
        <circle cx={x(pts[now].week)} cy={y(pts[now].e.totalSec)} r={3} fill="var(--red)" stroke="var(--paper)" strokeWidth={1.5} />
        <line x1={X0} x2={W - RIGHT} y1={y1} y2={y1} stroke="var(--ink)" strokeWidth={1} shapeRendering="crispEdges" />
        <WeekLabels x={x} y={H - 3} />
        {pts.map((p) => (
          <g
            key={p.week}
            {...tipProps({
              title: `Week ${p.week} · ${fmtDay(p.date)}`,
              value: `~${fmtRaceTime(p.e.totalSec)}`,
              rows: [
                { sport: "swim", value: fmtRaceTime(p.e.swimSec) },
                { sport: "bike", value: fmtRaceTime(p.e.bikeSec) },
                { sport: "run", value: fmtRaceTime(p.e.runSec) },
              ],
              note: `Range ${fmtRaceTime(p.e.lowSec)} to ${fmtRaceTime(p.e.highSec)}${p.projected ? ", if the plan is followed" : ""}.`,
            })}
          >
            <rect className="tip-hit tip-band" x={x(p.week) - pitch / 2} y={TOP} width={pitch} height={y1 - TOP} />
          </g>
        ))}
      </svg>
      <ul className="mt-3 space-y-1.5">
        {(
          [
            ["swim", race.swimSec, `${fmtRaceTime(race.swimSec / (RACE.swimM / 100))}/100 m`],
            ["bike", race.bikeSec, `${Math.round(race.ftpW * RACE.bikeShare)} W, ${(RACE.bikeM / race.bikeSec * 3.6).toFixed(1)} km/h`],
            ["run", race.runSec, `${fmtRaceTime(race.runSec / (RACE.runM / 1000))}/km`],
          ] as const
        ).map(([s, sec, how]) => (
          <li key={s} className="flex items-center gap-2">
            <SportPill sport={s} />
            <span className="num text-[0.8rem] text-ink">
              {fmtRaceTime(sec)}
              <span className="text-ink-soft"> at {how}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[0.88rem] leading-snug text-ink-soft">
        An estimate from your latest FTP, 5K and swim pace, moved by how planned training changes your fitness. Assumes 80% of FTP, a flat course with no wind, and 6 min of transitions. Range{" "}
        {fmtRaceTime(race.lowSec)} to {fmtRaceTime(race.highSec)}.
      </p>
    </ChartFrame>
  );
}
