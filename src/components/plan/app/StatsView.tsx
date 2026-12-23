"use client";

import { CalendarDays, ChartBar, ChartLine, HeartPulse, History, Scale, SlidersHorizontal, Trophy, TrendingUp } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { fmtDistance, fmtPlanMin } from "@/lib/plan/describe";
import { ENDURANCE, shareDone } from "@/lib/plan/metrics";
import { sportFill } from "../../training/charts/frame";
import { SportTag } from "./icons";
import { FoldChart, Widget } from "./bits";
import { usePlan } from "./context";
import { WeekWidget } from "./WeekWidget";

/** Server-rendered pieces the page hands over. */
export interface StatSlots {
  charts: { id: string; node: ReactNode }[];
  numbers: ReactNode;
  changes: ReactNode;
}

const CHART_ICON: Record<string, ReactNode> = { race: <Trophy />, hours: <ChartBar />, calendar: <CalendarDays />, cumulative: <TrendingUp />, long: <ChartLine />, fitness: <HeartPulse /> };

/** Planned against done since day one, sport by sport, in real units. */
function SinceStart() {
  const { a } = usePlan();
  const rows = ENDURANCE.map((s) => {
    const show = (v: { min: number; m: number }) => (s === "bike" ? fmtPlanMin(v.min) : fmtDistance(s, v.m));
    return { s, share: shareDone(s, a.soFar.planned[s], a.soFar.done[s]), done: show(a.soFar.done[s]), planned: show(a.soFar.planned[s]) };
  });
  return (
    <Widget id="since" icon={<Scale />} title="Done against planned" aside="Nov 2 to yesterday">
      <ul className="space-y-3.5">
        {rows.map((r) => (
          <li key={r.s} className="grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5">
            <SportTag sport={r.s} className="justify-self-start" />
            <span className="num text-right text-[0.88rem] leading-none">
              {r.done}
              <span className="text-ink-soft"> of {r.planned} planned</span>
            </span>
            <span className="neo-well col-span-2 block h-2.5 !rounded-full p-[2px]">
              {r.share ? <span className="block h-full min-w-1.5 rounded-full" style={{ width: `${Math.min(100, r.share * 100)}%`, background: sportFill[r.s] }} /> : null}
            </span>
          </li>
        ))}
      </ul>
    </Widget>
  );
}

export function StatsView({ charts, numbers, changes }: StatSlots) {
  const { a, go } = usePlan();
  // The calendar chart is server-rendered with plain links; open those days without a page load.
  const onClick = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    const link = (e.target as Element).closest("a[href*='view=day']");
    const date = link && new URL(link.getAttribute("href")!, location.href).searchParams.get("date");
    if (!date) return;
    e.preventDefault();
    go("day", date);
  };
  return (
    <section aria-labelledby="stats-title" onClick={onClick}>
      <h2 id="stats-title" className="font-serif text-[2rem] leading-none tracking-tight sm:text-[2.6rem]">
        Charts
      </h2>
      <div className="stats-cols mt-6">
        <WeekWidget week={a.week} />
        <SinceStart />
        {charts.map((c) => (
          <FoldChart key={c.id} id={c.id} icon={CHART_ICON[c.id]}>
            {c.node}
          </FoldChart>
        ))}
      </div>
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-2">
        <Widget id="numbers" icon={<SlidersHorizontal />} title="Your numbers" aside="Projections start here">
          {numbers}
        </Widget>
        <Widget id="changes" icon={<History />} title="Latest changes" aside="Yours and Claude's">
          {changes}
        </Widget>
      </div>
    </section>
  );
}
