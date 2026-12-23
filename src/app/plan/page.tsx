import { Bike, Footprints, Lock, LogOut, Waves } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { Mark } from "@/components/marks";
import { SiteHeader } from "@/components/SiteHeader";
import { AddBenchmark, EditSettings, RemoveBenchmark, UndoButton } from "@/components/plan/Editors";
import { PlanEffect } from "@/components/plan/PlanEffect";
import type { PlanStats } from "@/components/plan/app/context";
import { PlanApp } from "@/components/plan/app/PlanApp";
import { Fitness } from "@/components/plan/charts/Fitness";
import { LongSessions } from "@/components/plan/charts/LongSessions";
import { PlanCalendar } from "@/components/plan/charts/PlanCalendar";
import { PlanCumulative } from "@/components/plan/charts/PlanCumulative";
import { PlanHours } from "@/components/plan/charts/PlanHours";
import { RaceProjection } from "@/components/plan/charts/RaceProjection";
import { ScorePage } from "@/components/plan/score/ScorePage";
import { ChartTips } from "@/components/training/ChartTips";
import { fmtAgo } from "@/components/training/format";
import { requireAdmin } from "@/lib/admin/auth";
import { demoAllowed } from "@/lib/plan/demo";
import { describeChange, fmtPlanDay, fmtRaceTime } from "@/lib/plan/describe";
import { analyse, benchmarkAt, type Analysis } from "@/lib/plan/metrics";
import { recorded, usualStart } from "@/lib/plan/schedule";
import { scoreReport } from "@/lib/plan/score";
import { listChanges, loadPlan } from "@/lib/plan/store";
import type { Benchmark, BenchmarkKind, Plan, PlanChange } from "@/lib/plan/types";
import { site } from "@/lib/site";
import { todayISO } from "@/lib/training/dates";
import { loadTraining } from "@/lib/training/load";
import type { Activity } from "@/lib/training/types";
import { logout } from "./actions";
import "../training/training.css";
import "./plan.css";

export const metadata: Metadata = {
  title: "My training plan",
  robots: { index: false, follow: false },
};

type SearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

interface Source {
  plan: Plan;
  activities: Activity[];
  changes: PlanChange[];
  today: string;
  stravaError: string | null;
}

async function loadSource(demo: boolean): Promise<Source> {
  if (demo) {
    const { demoSource } = await import("@/lib/plan/mock");
    return demoSource();
  }
  await requireAdmin("/plan/login");
  const [plan, training, changes] = await Promise.all([loadPlan(), loadTraining(), listChanges({ limit: 100 })]);
  return { plan, activities: training.activities, changes, today: todayISO(plan.settings.timeZone), stravaError: training.error };
}

function Header({ children }: { children?: ReactNode }) {
  return (
    <header className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <h1 className="flex items-center gap-3 font-serif text-[2rem] leading-none tracking-tight sm:text-[2.6rem]">
          <Mark className="h-8 w-8 shrink-0 text-red sm:h-9 sm:w-9" />
          <span>
            My <em className="text-red">training plan</em>
          </span>
        </h1>
        {children}
      </div>
      <Image src="/ironman-703-texas.png" alt={site.race.name} width={964} height={415} className="dark:brightness-110 hidden h-14 w-auto sm:block" priority />
    </header>
  );
}

const TEST: Record<BenchmarkKind, { label: string; icon: ReactNode; show: (v: number) => string }> = {
  ftp_w: { label: "Bike FTP", icon: <Bike />, show: (v) => `${Math.round(v)} W` },
  run_5k_sec: { label: "Run 5K", icon: <Footprints />, show: (v) => fmtRaceTime(v) },
  swim_100_sec: { label: "Swim per 100 m", icon: <Waves />, show: (v) => fmtRaceTime(v) },
};

function Numbers({ plan, a, readOnly }: { plan: Plan; a: Analysis; readOnly: boolean }) {
  const s = plan.settings;
  const inForce = new Set((Object.keys(TEST) as BenchmarkKind[]).map((k) => benchmarkAt(plan.benchmarks, k, a.today)?.id));
  const line = (b: Benchmark) => (
    <li key={b.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1.5 border-b border-rule py-2 last:border-0">
      <span className={`flex w-40 shrink-0 items-center gap-2 ${inForce.has(b.id) ? "" : "text-ink-soft"}`}>
        <span className="neo-icon">{TEST[b.kind].icon}</span>
        {TEST[b.kind].label}</span>
      <span className={`num ${inForce.has(b.id) ? "text-ink" : "text-ink-soft line-through"}`}>{TEST[b.kind].show(b.value)}</span>
      <span className="min-w-0 flex-1 text-[0.98rem] text-ink-soft">
        {fmtPlanDay(b.date)}
        {b.note ? `, ${b.note}` : ""}
      </span>
      {readOnly ? null : <RemoveBenchmark benchmark={b} />}
    </li>
  );
  return (
    <>
      <ul className="text-[1.05rem]">{[...plan.benchmarks].sort((x, y) => x.kind.localeCompare(y.kind) || y.date.localeCompare(x.date)).map(line)}</ul>
      {readOnly ? null : <AddBenchmark today={a.today} />}
      <p className="mt-5 text-[1.02rem] text-ink-soft">
        Goal {fmtRaceTime(s.goalSec)} · {s.weightKg} kg · threshold heart rate {s.thresholdHrBike} on the bike and {s.thresholdHrRun} on the run, used to estimate load · {s.timeZone.replace("_", " ")} time
      </p>
      {s.reference ? (
        <ul className="mt-3 space-y-1 text-[1.02rem] leading-snug">
          {s.reference.split("\n").map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      ) : null}
      {readOnly ? null : <EditSettings key={JSON.stringify(s)} settings={s} />}
    </>
  );
}

/** Runs of changes made in one go (a week rearranged, a batch added) fold into one line. */
function groupChanges(changes: PlanChange[]): PlanChange[][] {
  const groups: PlanChange[][] = [];
  for (const c of changes) {
    const last = groups.at(-1);
    const prev = last?.at(-1);
    if (last && prev && prev.by === c.by && prev.via === c.via && Math.abs(Date.parse(prev.at) - Date.parse(c.at)) < 90_000) last.push(c);
    else groups.push([c]);
  }
  return groups.flatMap((g) => (g.length > 2 ? [g] : g.map((c) => [c])));
}

function Changes({ changes, readOnly }: { changes: PlanChange[]; readOnly: boolean }) {
  const line = (c: PlanChange) => (
    <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-rule py-2 last:border-0">
      <span className="min-w-0 flex-1 basis-64 text-[1.02rem] leading-snug">
        {describeChange(c)}{" "}
        <span className="label whitespace-nowrap">
          {c.by}, {fmtAgo(c.at)}
        </span>
      </span>
      {readOnly ? null : <UndoButton ids={[c.id]} />}
    </li>
  );
  return changes.length ? (
        <ul>
          {groupChanges(changes)
            .slice(0, 12)
            .map((g) =>
              g.length === 1 ? (
                line(g[0])
              ) : (
                <li key={g[0].id} className="border-b border-rule py-2 last:border-0">
                  <details>
                    <summary className="cursor-pointer text-[1.02rem] leading-snug">
                      {g.length} changes together, the last one: {describeChange(g[0]).replace(/^./, (x) => x.toLowerCase())}{" "}
                      <span className="label whitespace-nowrap">
                        {g[0].by}, {fmtAgo(g[0].at)}
                      </span>
                    </summary>
                    {readOnly ? null : <UndoButton ids={g.map((c) => c.id)} />}
                    <ul className="mt-1 border-l border-rule pl-4">{g.map(line)}</ul>
                  </details>
                </li>
              ),
            )}
        </ul>
      ) : (
        <p className="text-[1.02rem] text-ink-soft">Nothing has changed since the plan was loaded.</p>
      );
}

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

async function Body({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  // Today's date is request-time data, on the demo as well.
  await connection();
  const demo = first(params.demo) === "1" && demoAllowed();
  const { plan, activities, changes, today, stravaError } = await loadSource(demo);
  // The demo can also show the editors; saving from it is refused without a session.
  const readOnly = demo && first(params.edit) !== "1";
  const a = analyse(plan, activities, today);
  const score = scoreReport(plan, activities, a);
  const acts = recorded(activities);
  const stats: PlanStats = { today: a.today, week: a.week, done: a.done, links: a.links, weeks: a.weeks, block: a.block, race: a.race, raceDay: a.raceDay, raceStretch: a.raceStretch, soFar: a.soFar, score: { now: score.now, gap: score.gap, weekChange: score.weekChange } };
  const dayHref = (date: string) => `/plan?${demo ? `demo=1&${readOnly ? "" : "edit=1&"}` : ""}view=day&date=${date}`;

  return (
    <>
      <Header>
        <div className="label mt-3">
          {demo ? (
            "Made-up data"
          ) : (
            <form action={logout} className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <Lock aria-hidden="true" className="h-3.5 w-3.5 text-red" />
                Private
              </span>
              <button type="submit" className="neo-act">
                <LogOut aria-hidden="true" />
                Sign out
              </button>
            </form>
          )}
        </div>
      </Header>

      {stravaError ? (
        <p role="alert" className="mt-6 text-red">
          Strava data didn&apos;t load, so nothing shows as done right now. Reload in a minute.
        </p>
      ) : null}

      <PlanApp
        plan={plan}
        a={stats}
        acts={acts}
        usual={usualStart(acts)}
        readOnly={readOnly}
        slots={{
          score: <ScorePage r={score} blocks={plan.blocks} hrefFor={dayHref} />,
          charts: [
            { id: "race", node: <RaceProjection a={a} settings={plan.settings} /> },
            { id: "hours", node: <PlanHours a={a} selected={a.week} /> },
            { id: "calendar", node: <PlanCalendar items={plan.items} a={a} hrefFor={dayHref} /> },
            { id: "cumulative", node: <PlanCumulative items={plan.items} a={a} /> },
            { id: "long", node: <LongSessions a={a} /> },
            { id: "fitness", node: <Fitness a={a} score={score} /> },
          ],
          numbers: <Numbers plan={plan} a={a} readOnly={readOnly} />,
          changes: <Changes changes={changes} readOnly={readOnly} />,
        }}
      />
      <ChartTips />
      <PlanEffect weeks={a.weeks.map((w) => w.plannedMin)} finishSec={a.raceDay?.totalSec ?? null} />
    </>
  );
}

export default function PlanPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <SiteHeader current="plan" />
      <div className="training neo px-4 py-6 sm:px-6 sm:py-10">
        <article className="sheet relative mx-auto w-full max-w-[1400px] px-0 py-2 sm:px-8 sm:py-10 lg:px-12 lg:py-12">
          <Suspense fallback={<Header />}>
            <Body searchParams={searchParams} />
          </Suspense>
        </article>
      </div>
    </>
  );
}
