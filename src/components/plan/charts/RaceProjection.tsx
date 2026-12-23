import { TRAINING_WEEKS } from "@/lib/training/dates";
import { RACE, type Analysis } from "@/lib/plan/metrics";
import { fmtRaceTime } from "@/lib/plan/describe";
import type { PlanSettings } from "@/lib/plan/types";
import { ChartFrame } from "../../training/charts/frame";
import { fmtDay } from "../../training/format";
import { SportTag } from "../app/icons";
import { tipProps } from "../../training/tips";
import { BOTTOM, GridLine, RIGHT, TOP, W, WeekLabels, curvePath } from "./axis";

const H = 134;
const X0 = 26;

/** Projected finish by week: how the race would go in that week's shape, with its range, the stretch line and the goal. */
export function RaceProjection({ a, settings }: { a: Analysis; settings: PlanSettings }) {
  const pts = a.race.flatMap((r) => (r.estimate ? [{ ...r, e: r.estimate }] : []));
  const race = a.raceDay;
  const stretch = a.raceStretch;
  if (pts.length < 2 || !race || !stretch) {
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
  const band = `${curvePath(pts.map((p) => at(p, p.e.highSec)))} ${curvePath(pts.toReversed().map((p) => at(p, p.e.lowSec))).replace("M", "L")} Z`;
  const now = Math.max(0, pts.findLastIndex((p) => !p.projected));
  const push = pts.slice(now).flatMap((p) => (p.stretch ? [[x(p.week), y(p.stretch.totalSec)] as [number, number]] : []));
  const today = pts[now].e;

  return (
    <ChartFrame
      title="Projected finish"
      meta={`~${fmtRaceTime(race.totalSec)} on Apr 4`}
      className="ember"
      label="Projected race finish by week"
      summary={`An estimate, not a promise: about ${fmtRaceTime(race.totalSec)} on race day, between ${fmtRaceTime(race.lowSec)} and ${fmtRaceTime(race.highSec)}, training as in the last four weeks. About ${fmtRaceTime(stretch.totalSec)} with every session done and a calm day. The goal is ${fmtRaceTime(settings.goalSec)}.`}
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full">
        {ticks.map((t) => (
          <GridLine key={t} y={y(t)} label={fmtRaceTime(t)} x0={X0} />
        ))}
        <path d={band} fill="var(--red)" fillOpacity={0.1} />
        <line x1={X0} x2={W - RIGHT} y1={y(settings.goalSec)} y2={y(settings.goalSec)} stroke="var(--ink)" strokeWidth={1} />
        <text x={W - RIGHT} y={y(settings.goalSec) + (y(settings.goalSec) < TOP + 10 ? 9 : -3)} fontSize={8} textAnchor="end">
          GOAL {fmtRaceTime(settings.goalSec)}
        </text>
        <path className="glow-line" d={curvePath(pts.slice(0, now + 1).map((p) => at(p, p.e.totalSec)))} fill="none" stroke="var(--red)" strokeWidth={2.25} strokeLinecap="round" />
        <path d={curvePath(pts.slice(now).map((p) => at(p, p.e.totalSec)))} fill="none" stroke="var(--red)" strokeWidth={2} strokeDasharray="3 3" strokeOpacity={0.7} />
        <path d={curvePath(push)} fill="none" stroke="var(--ink)" strokeWidth={1} strokeDasharray="1.5 2.5" />
        <text x={W - RIGHT} y={Math.min(y1 - 3, y(stretch.totalSec) + 10)} fontSize={8} textAnchor="end">
          STRETCH {fmtRaceTime(stretch.totalSec)}
        </text>
        <circle cx={x(pts[now].week)} cy={y(pts[now].e.totalSec)} r={7} fill="var(--red)" fillOpacity={0.2} />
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
              note: `Range ${fmtRaceTime(p.e.lowSec)} to ${fmtRaceTime(p.e.highSec)}.${p.projected && p.stretch ? ` Stretch ${fmtRaceTime(p.stretch.totalSec)}.` : ""}`,
            })}
          >
            <rect className="tip-hit tip-band" x={x(p.week) - pitch / 2} y={TOP} width={pitch} height={y1 - TOP} />
          </g>
        ))}
      </svg>
      <ul className="mt-3 space-y-1.5">
        {(
          [
            ["swim", today.swimSec, race.swimSec, `${fmtRaceTime(race.swimSec / (RACE.swimM / 100))}/100 m`],
            ["bike", today.bikeSec, race.bikeSec, `${Math.round(race.raceW)} W`],
            ["run", today.runSec, race.runSec, `${fmtRaceTime(race.runSec / (RACE.runM / 1000))}/km`],
          ] as const
        ).map(([s, nowSec, sec, how]) => (
          <li key={s} className="flex items-center gap-2">
            <SportTag sport={s} />
            <span className="num text-[0.8rem] text-ink">
              <span className="text-ink-soft">{fmtRaceTime(nowSec)} today, </span>
              {fmtRaceTime(sec)}
              <span className="text-ink-soft"> at {how}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[0.88rem] leading-snug text-ink-soft">
        Likely {fmtRaceTime(race.lowSec)} to {fmtRaceTime(race.highSec)}, from your tests, your longest sessions and the training still planned, done at the rate of your last four weeks. Assumes{" "}
        {Math.round(RACE.bikeShare * 100)}% of FTP, the usual Galveston wind and {RACE.transitionsSec / 60} min of transitions, {settings.aeroBarsFrom ? `with aero bars on the bike from ${fmtDay(settings.aeroBarsFrom)}` : "without aero bars"}. The stretch line is every session done and a calm day.
      </p>
    </ChartFrame>
  );
}
