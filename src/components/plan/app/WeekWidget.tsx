"use client";

import { Target } from "lucide-react";
import { fmtDistance, fmtPlanMin } from "@/lib/plan/describe";
import { ENDURANCE, type WeekStat } from "@/lib/plan/metrics";
import { weekStartFor } from "@/lib/training/dates";
import { sportFill } from "../../training/charts/frame";
import { fmtHM, fmtWeekRange } from "../../training/format";
import { Measure } from "../../training/StatStrip";
import { SportTag } from "./icons";
import { Widget } from "./bits";
import { usePlan } from "./context";

const R = 34;
const AROUND = 2 * Math.PI * R;

export function Ring({ share, children }: { share: number; children: React.ReactNode }) {
  return (
    <div className="neo-dial relative grid h-[104px] w-[104px] shrink-0 place-items-center rounded-full">
      <svg viewBox="0 0 88 88" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="44" cy="44" r={R} fill="none" stroke="var(--track)" strokeWidth="7" />
        {share > 0 ? <circle cx="44" cy="44" r={R} fill="none" stroke="var(--red)" strokeWidth="7" strokeLinecap="round" className="glow-line" strokeDasharray={`${Math.min(1, share) * AROUND} ${AROUND}`} /> : null}
      </svg>
      <div className="relative text-center">{children}</div>
    </div>
  );
}

/** One line per sport: how much of the week's target is in. */
function Rows({ w, wide }: { w: WeekStat; wide: boolean }) {
  const rows = [
    ...ENDURANCE.map((s) => {
      const bike = s === "bike";
      const show = (v: { min: number; m: number }) => (bike ? fmtPlanMin(v.min) : fmtDistance(s, v.m));
      return { sport: s, done: show(w.done[s]), planned: show(w.planned[s]), share: bike ? w.done[s].min / w.planned[s].min : w.done[s].m / w.planned[s].m };
    }),
    { sport: "strength" as const, done: String(w.done.strength.count), planned: `${w.planned.strength.count} days`, share: w.done.strength.count / w.planned.strength.count },
  ];
  return (
    <ul className={wide ? "grid flex-1 gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-4" : "mt-4 space-y-3"}>
      {rows.map((r) => (
        <li key={r.sport} className="grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5">
          <SportTag sport={r.sport} className="justify-self-start" />
          <span className="num whitespace-nowrap text-right text-[1.05rem] leading-none">
            <Measure>{r.done}</Measure>
            <span className="text-[0.82rem] text-ink-soft"> of {r.planned}</span>
          </span>
          <span className="neo-well col-span-2 block h-2.5 !rounded-full p-[2px]">
            {r.share > 0 ? <span className="block h-full min-w-1.5 rounded-full" style={{ width: `${Math.min(100, r.share * 100)}%`, background: sportFill[r.sport] }} /> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The week's targets and what is done of them, named by week so no number floats free. */
export function WeekWidget({ week, wide = false }: { week: number; wide?: boolean }) {
  const { a } = usePlan();
  const w = a.weeks[week - 1];
  const now = week === a.week;
  return (
    <Widget id="week" icon={<Target />} title={now ? "This week" : `Week ${week}`} aside={fmtWeekRange(weekStartFor(week))}>
      <div className={wide ? "flex flex-col gap-x-8 gap-y-5 lg:flex-row lg:items-center" : ""}>
      <div className={`flex items-center gap-4 ${wide ? "lg:w-[17rem] lg:shrink-0" : ""}`}>
        <Ring share={w.plannedMin ? w.doneMin / w.plannedMin : 0}>
          <span className="num block text-[1.2rem] leading-none"><Measure>{fmtHM(w.doneMin * 60)}</Measure></span>
        </Ring>
        <p className="font-serif text-[1.1rem] leading-snug">
          {week > a.week ? "Nothing done yet." : `${fmtHM(w.doneMin * 60)} done`}
          <span className="block text-ink-soft">
            of {fmtHM(w.plannedMin * 60)} planned {now ? "this week" : `in week ${week}`}, without lifting
          </span>
        </p>
      </div>
        <Rows w={w} wide={wide} />
      </div>
    </Widget>
  );
}
