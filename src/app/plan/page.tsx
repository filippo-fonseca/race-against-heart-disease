import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type CSSProperties, type ReactNode } from "react";
import { Mark } from "@/components/marks";
import { SiteHeader } from "@/components/SiteHeader";
import { BlockStrip } from "@/components/plan/BlockStrip";
import { AddBenchmark, AddItem, AddNote, EditBlock, EditSettings, EditWeek, NoteCard, RemoveBenchmark, UndoButton } from "@/components/plan/Editors";
import { DayDrop } from "@/components/plan/DayDrop";
import { ItemCard } from "@/components/plan/ItemCard";
import { PlanEffect } from "@/components/plan/PlanEffect";
import { ScaleWeeks } from "@/components/plan/ScaleWeeks";
import { dayViews, weekDates } from "@/components/plan/views";
import { Fitness } from "@/components/plan/charts/Fitness";
import { LongSessions } from "@/components/plan/charts/LongSessions";
import { PlanCalendar } from "@/components/plan/charts/PlanCalendar";
import { PlanCumulative } from "@/components/plan/charts/PlanCumulative";
import { PlanHours } from "@/components/plan/charts/PlanHours";
import { RaceProjection } from "@/components/plan/charts/RaceProjection";
import { ChartTips } from "@/components/training/ChartTips";
import { SportPill } from "@/components/training/SportPill";
import { fmtAgo, fmtHM, fmtHours, fmtShort, fmtWeekRange } from "@/components/training/format";
import { requireAdmin } from "@/lib/admin/auth";
import { demoAllowed } from "@/lib/plan/demo";
import { describeChange, fmtDistance, fmtPlanDay, fmtPlanMin, fmtRaceTime } from "@/lib/plan/describe";
import { ENDURANCE, analyse, benchmarkAt, blockAt, shareDone, type Analysis, type Endurance } from "@/lib/plan/metrics";
import { listChanges, loadPlan } from "@/lib/plan/store";
import type { Benchmark, BenchmarkKind, Plan, PlanChange } from "@/lib/plan/types";
import { site } from "@/lib/site";
import { TRAINING_DAYS, TRAINING_START, TRAINING_WEEKS, addDays, dayNumber, daysToRace, todayISO, weekStartFor } from "@/lib/training/dates";
import { loadTraining } from "@/lib/training/load";
import type { Activity } from "@/lib/training/types";
import { logout } from "./actions";
import "../training/training.css";

export const metadata: Metadata = {
  title: "My training plan",
  robots: { index: false, follow: false },
};

const step = (i: number) => ({ "--i": i }) as CSSProperties;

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

/* ------------------------------------------------------------------ */
/* Header and figures                                                   */
/* ------------------------------------------------------------------ */

function Header({ children }: { children?: ReactNode }) {
  return (
    <>
      <div aria-hidden="true" className="hero-aura hero-aura--compact">
        <span className="hero-aura-blob hero-aura-cool" />
        <span className="hero-aura-blob hero-aura-red" />
        <span className="hero-aura-blob hero-aura-warm" />
      </div>
      <header className="rise flex items-center justify-between gap-4" style={step(0)}>
        <div className="min-w-0">
          <h1 className="flex items-center gap-3 font-serif text-[2rem] leading-none tracking-tight sm:text-[2.6rem]">
            <Mark className="h-8 w-8 shrink-0 text-red sm:h-9 sm:w-9" />
            <span>
              My <em className="text-red">training plan</em>
            </span>
          </h1>
          {children}
        </div>
        <Image src="/ironman-703-texas.png" alt={site.race.name} width={964} height={415} className="hidden h-16 w-auto sm:block" priority />
      </header>
      <div className="rise mt-5 h-px w-full bg-red" style={step(1)} />
    </>
  );
}

function Figure({ value, unit, label, accent = false }: { value: string; unit?: string; label: string; accent?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col-reverse items-center justify-end text-center">
      <dt className="label mt-2">{label}</dt>
      <dd className={`num whitespace-nowrap text-[1.7rem] leading-none tracking-tight sm:text-[2.2rem] ${accent ? "text-red" : "text-ink"}`}>
        {value}
        {unit ? <span className="ml-1 text-[0.9rem] text-ink-soft">{unit}</span> : null}
      </dd>
    </div>
  );
}

const amount = (s: Endurance, v: { min: number; m: number }) => (s === "bike" ? fmtPlanMin(v.min) : fmtDistance(s, v.m));

function Figures({ a }: { a: Analysis }) {
  const w = a.weeks[a.week - 1];
  return (
    <div className="panel rise px-4 py-5 sm:px-8" style={step(2)}>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-4">
        <Figure value={String(Math.max(0, daysToRace(a.today)))} label="Days to IRONMAN Texas" accent />
        <Figure value={fmtHours(w.doneMin * 60)} unit={`of ${fmtHours(w.plannedMin * 60)} h`} label="This week" />
        <Figure value={a.soFar.ratio === null ? "0" : String(Math.round(a.soFar.ratio * 100))} unit="%" label="Of the plan done so far" />
        <Figure value={a.raceDay ? `~${fmtRaceTime(a.raceDay.totalSec)}` : "?"} label="Projected finish" />
      </dl>
      <dl className="mt-5 grid grid-cols-1 gap-x-6 gap-y-3 border-t border-rule pt-4 sm:grid-cols-4">
        {ENDURANCE.map((s) => (
          <div key={s} className="flex items-center gap-2.5 sm:justify-center">
            <dt className="flex">
              <SportPill sport={s} />
            </dt>
            <dd className="num whitespace-nowrap text-[0.98rem] leading-none text-ink">
              {amount(s, w.done[s])}
              <span className="text-ink-soft"> of {amount(s, w.planned[s])}</span>
            </dd>
          </div>
        ))}
        <div className="flex items-center gap-2.5 sm:justify-center">
          <dt className="flex">
            <SportPill sport="strength" />
          </dt>
          <dd className="num whitespace-nowrap text-[0.98rem] leading-none text-ink">
            {w.done.strength.count}
            <span className="text-ink-soft"> of {w.planned.strength.count}</span>
          </dd>
        </div>
      </dl>
    </div>
  );
}

function Heading({ id, title, aside }: { id?: string; title: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-rule pb-2">
      <h2 id={id} className="label !text-ink scroll-mt-28">
        {title}
      </h2>
      {aside ? <span className="label">{aside}</span> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Today and the week                                                   */
/* ------------------------------------------------------------------ */

/** Sports done that day with nothing planned for them. */
function Extra({ plan, a, date }: { plan: Plan; a: Analysis; date: string }) {
  const d = a.done.get(date);
  if (!d) return null;
  const extra = (["swim", "bike", "run", "strength"] as const).filter((s) => d[s].count > 0 && !plan.items.some((i) => i.date === date && i.sport === s));
  if (extra.length === 0) return null;
  return (
    <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.98rem] text-ink-soft">
      Also did
      {extra.map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <SportPill sport={s} />
          <span className="num text-[0.85rem]">{[d[s].m > 0 && s !== "strength" ? fmtDistance(s, d[s].m) : null, fmtPlanMin(d[s].min)].filter(Boolean).join(" in ")}</span>
        </span>
      ))}
    </p>
  );
}

function Notes({ plan, date, readOnly }: { plan: Plan; date: string; readOnly: boolean }) {
  const notes = plan.notes.filter((n) => n.date === date);
  if (notes.length === 0) return null;
  return (
    <div className="mt-4 space-y-4">
      {notes.map((n) => (
        <NoteCard key={`${n.id}-${n.version}`} note={n} readOnly={readOnly} />
      ))}
    </div>
  );
}

function Today({ plan, a, readOnly }: { plan: Plan; a: Analysis; readOnly: boolean }) {
  const views = dayViews(plan.items, a, a.today);
  const total = views.reduce((n, v) => n + (v.item.minutes ?? 0), 0);
  const tomorrow = addDays(a.today, 1);
  const next = plan.items.filter((i) => i.date === tomorrow);
  const latest = plan.notes.filter((n) => n.kind === "briefing" && n.date < a.today).sort((x, y) => y.date.localeCompare(x.date))[0];
  return (
    <section aria-labelledby="today" className="rise order-first lg:order-none" style={step(3)}>
      <Heading id="today" title={<span className="text-red">Today · {fmtPlanDay(a.today)}</span>} aside={total ? `${fmtHM(total * 60)} planned` : undefined} />
      {views.length ? (
        <ul className="mt-4 space-y-4">
          {views.map((v) => (
            <ItemCard key={`${v.item.id}-${v.item.version}`} view={v} big readOnly={readOnly} />
          ))}
        </ul>
      ) : (
        <p className="mt-4 font-serif text-[1.3rem]">Rest day. Nothing planned.</p>
      )}
      <Extra plan={plan} a={a} date={a.today} />
      <Notes plan={plan} date={a.today} readOnly={readOnly} />
      {readOnly ? null : (
        <div className="mt-3 flex flex-wrap gap-x-6">
          <AddItem date={a.today} />
          <AddNote date={a.today} />
        </div>
      )}
      <p className="mt-4 text-[1.02rem] text-ink-soft">
        <span className="label !text-ink">Tomorrow</span> {next.length ? next.map((i) => `${i.title}${i.distanceM && i.sport !== "bike" ? ` (${fmtDistance(i.sport, i.distanceM)})` : ""}`).join(", ") : "Rest day"}
      </p>
      {latest ? (
        <div className="mt-6">
          <div className="label">Last briefing, {fmtPlanDay(latest.date)}</div>
          <div className="mt-2">
            <NoteCard key={`${latest.id}-${latest.version}`} note={latest} readOnly={readOnly} />
          </div>
        </div>
      ) : null}
    </section>
  );
}

function Week({ plan, a, week, hrefFor, readOnly }: { plan: Plan; a: Analysis; week: number; hrefFor: (w: number) => string; readOnly: boolean }) {
  const meta = plan.weeks.find((w) => w.week === week);
  const place = blockAt(plan.blocks, week);
  const stat = a.weeks[week - 1];
  const arrow = "label !text-ink hover:!text-red";
  return (
    <section aria-labelledby="week" className="rise" style={step(4)}>
      <Heading
        id="week"
        title={`Week ${week} · ${fmtWeekRange(weekStartFor(week))}`}
        aside={
          <span className="inline-flex gap-4">
            {week > 1 ? (
              <Link href={hrefFor(week - 1)} scroll={false} className={arrow}>
                ← Week {week - 1}
              </Link>
            ) : null}
            {week < TRAINING_WEEKS ? (
              <Link href={hrefFor(week + 1)} scroll={false} className={arrow}>
                Week {week + 1} →
              </Link>
            ) : null}
          </span>
        }
      />
      <div className="mt-3">
        <p className="font-serif text-[1.35rem] leading-snug">
          {meta?.focus || "No focus set"}
          {meta?.recovery ? <span className="label ml-2">Recovery week</span> : null}
        </p>
        <p className="label mt-1">
          {place ? `${place.block.name} block, week ${place.weekOf} of ${place.weeks} · ` : ""}
          {week > a.week ? `${fmtHM(stat.plannedMin * 60)} planned` : `${fmtHM(stat.doneMin * 60)} of ${fmtHM(stat.plannedMin * 60)}`} ·{" "}
          {ENDURANCE.map((s) => amount(s, stat.planned[s])).join(", ")}
        </p>
        {meta?.notes ? <p className="mt-1.5 text-[1.02rem] text-ink-soft">{meta.notes}</p> : null}
        {readOnly || !meta ? null : (
          <div className="mt-1 flex flex-wrap items-center gap-x-6 gap-y-1">
            <EditWeek key={meta.version} week={meta} />
            {week >= a.week ? <ScaleWeeks from={week} to={week} what={`week ${week}`} /> : null}
          </div>
        )}
      </div>
      <ol className="mt-5 space-y-6">
        {weekDates(week).map((date) => {
          const views = dayViews(plan.items, a, date);
          const isToday = date === a.today;
          const min = views.reduce((n, v) => n + (v.item.minutes ?? 0), 0);
          return (
            <DayDrop key={date} id={`plan-${date}`} date={date} className="scroll-mt-28">
              <h3 className={`label flex justify-between ${isToday ? "!text-red" : "!text-ink"}`}>
                <span>
                  {fmtPlanDay(date)}
                  {isToday ? " · Today" : ""}
                </span>
                <span className="text-ink-soft">{min ? fmtHM(min * 60) : ""}</span>
              </h3>
              {views.length ? (
                <ul className="mt-1">
                  {views.map((v) => (
                    <ItemCard key={`${v.item.id}-${v.item.version}`} view={v} readOnly={readOnly} />
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-[1.02rem] text-ink-soft">Rest</p>
              )}
              <Extra plan={plan} a={a} date={date} />
              {isToday ? null : <Notes plan={plan} date={date} readOnly={readOnly} />}
              {readOnly ? null : (
                <div className="mt-1 flex flex-wrap gap-x-6">
                  <AddItem date={date} />
                  <AddNote date={date} />
                </div>
              )}
            </DayDrop>
          );
        })}
      </ol>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* How it is going, blocks, numbers, changes                            */
/* ------------------------------------------------------------------ */

function HowItsGoing({ a }: { a: Analysis }) {
  const rows = ENDURANCE.map((s) => ({ s, share: shareDone(s, a.soFar.planned[s], a.soFar.done[s]), planned: amount(s, a.soFar.planned[s]), done: amount(s, a.soFar.done[s]) }));
  const measured = rows.filter((r) => r.share !== null);
  if (measured.length === 0) return null;
  const low = measured.reduce((x, r) => (r.share! < x.share! ? r : x));
  const name = { swim: "swimming", bike: "riding", run: "running" };
  const recent = a.lastFourWeeks.ratio;
  return (
    <section aria-labelledby="going" className="rise" style={step(5)}>
      <Heading id="going" title="How it's going" aside="Nov 2 to yesterday" />
      <p className="mt-3 font-serif text-[1.35rem] leading-snug">
        {Math.round((a.soFar.ratio ?? 0) * 100)}% of the plan done so far
        {recent !== null ? `, ${Math.round(recent * 100)}% over the last four weeks` : ""}.
        {low.share! < 0.9 ? ` ${name[low.s][0].toUpperCase()}${name[low.s].slice(1)} is furthest behind.` : ""}
      </p>
      <ul className="mt-4 space-y-3">
        {rows.map((r) => (
          <li key={r.s} className="grid grid-cols-[3.4rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 sm:grid-cols-[3.4rem_minmax(0,1fr)_auto]">
            <SportPill sport={r.s} className="justify-self-start" />
            <span className="relative block h-2 overflow-hidden rounded-full bg-ink/10">
              <span className="absolute inset-y-0 left-0 rounded-full bg-ink" style={{ width: `${Math.min(100, Math.round((r.share ?? 0) * 100))}%` }} />
            </span>
            <span className="num col-start-2 whitespace-nowrap text-[0.85rem] text-ink sm:col-start-3">
              {r.share === null ? "0" : Math.round(r.share * 100)}%<span className="text-ink-soft"> · {r.done} of {r.planned}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Blocks({ plan, a, readOnly }: { plan: Plan; a: Analysis; readOnly: boolean }) {
  return (
    <section aria-labelledby="blocks">
      <Heading id="blocks" title="Blocks" />
      <ol className="mt-4 grid gap-x-8 gap-y-6 sm:grid-cols-2">
        {plan.blocks.map((b) => {
          const here = a.week >= b.startWeek && a.week <= b.endWeek;
          const min = a.weeks.slice(b.startWeek - 1, b.endWeek).reduce((n, w) => ({ p: n.p + w.plannedMin, d: n.d + w.doneMin }), { p: 0, d: 0 });
          return (
            <li key={b.id} className={`border-l-2 pl-4 ${here ? "border-red" : b.endWeek < a.week ? "border-ink" : "border-rule"}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <h3 className="font-serif text-[1.3rem] leading-snug">
                  {b.name}
                  {here ? <span className="label ml-2 !text-red">Week {a.week - b.startWeek + 1} of {b.endWeek - b.startWeek + 1}</span> : null}
                </h3>
                <span className="label basis-full">
                  Weeks {b.startWeek}-{b.endWeek} · {fmtShort(weekStartFor(b.startWeek))} to {fmtShort(addDays(weekStartFor(b.endWeek), 6))}
                </span>
              </div>
              {b.focus ? <p className="text-[1.05rem] leading-snug">{b.focus}</p> : null}
              {b.keySessions ? <p className="text-[1.02rem] leading-snug text-ink-soft">{b.keySessions}</p> : null}
              <p className="label mt-1">{b.startWeek > a.week ? `${fmtHM(min.p * 60)} planned` : `${fmtHM(min.d * 60)} of ${fmtHM(min.p * 60)}`}</p>
              {readOnly ? null : (
                <div className="flex flex-wrap items-center gap-x-6">
                  <EditBlock key={b.version} block={b} />
                  {b.endWeek >= a.week ? <ScaleWeeks from={b.startWeek} to={b.endWeek} what={`the ${b.name} block`} /> : null}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

const TEST: Record<BenchmarkKind, { label: string; show: (v: number) => string }> = {
  ftp_w: { label: "Bike FTP", show: (v) => `${Math.round(v)} W` },
  run_5k_sec: { label: "Run 5K", show: (v) => fmtRaceTime(v) },
  swim_100_sec: { label: "Swim per 100 m", show: (v) => fmtRaceTime(v) },
};

function Numbers({ plan, a, readOnly }: { plan: Plan; a: Analysis; readOnly: boolean }) {
  const s = plan.settings;
  const inForce = new Set((Object.keys(TEST) as BenchmarkKind[]).map((k) => benchmarkAt(plan.benchmarks, k, a.today)?.id));
  const line = (b: Benchmark) => (
    <li key={b.id} className="flex flex-wrap items-baseline gap-x-3 border-b border-rule py-2 last:border-0">
      <span className={`w-32 shrink-0 ${inForce.has(b.id) ? "" : "text-ink-soft"}`}>{TEST[b.kind].label}</span>
      <span className={`num ${inForce.has(b.id) ? "text-ink" : "text-ink-soft line-through"}`}>{TEST[b.kind].show(b.value)}</span>
      <span className="min-w-0 flex-1 text-[0.98rem] text-ink-soft">
        {fmtPlanDay(b.date)}
        {b.note ? `, ${b.note}` : ""}
      </span>
      {readOnly ? null : <RemoveBenchmark benchmark={b} />}
    </li>
  );
  return (
    <section aria-labelledby="numbers">
      <Heading id="numbers" title="Your numbers" aside="Projections start from these" />
      <ul className="mt-2 text-[1.05rem]">{[...plan.benchmarks].sort((x, y) => x.kind.localeCompare(y.kind) || y.date.localeCompare(x.date)).map(line)}</ul>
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
    </section>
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
  return (
    <section aria-labelledby="changes">
      <Heading id="changes" title="Latest changes" aside="Yours and Claude's" />
      {changes.length ? (
        <ul className="mt-1">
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
        <p className="mt-3 text-[1.02rem] text-ink-soft">Nothing has changed since the plan was loaded.</p>
      )}
    </section>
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
  const asked = Number.parseInt(first(params.week) ?? "", 10);
  const week = asked >= 1 && asked <= TRAINING_WEEKS ? asked : a.week;
  const hrefFor = (w: number) => `/plan?${demo ? `demo=1&${readOnly ? "" : "edit=1&"}` : ""}week=${w}`;
  const day = today < TRAINING_START ? "Day 1 is Nov 2" : `Day ${Math.min(dayNumber(today), TRAINING_DAYS)} of ${TRAINING_DAYS}`;
  const chart = "min-w-[280px] snap-start lg:min-w-0";

  return (
    <>
      <Header>
        <div className="label mt-3 flex flex-wrap gap-x-1.5 gap-y-1">
          <span className="whitespace-nowrap !text-ink">{day}</span>
          <span className="whitespace-nowrap">
            · Week {a.week} of {TRAINING_WEEKS}
          </span>
          {a.block ? (
            <span className="whitespace-nowrap !text-red">
              · {a.block.block.name} block, week {a.block.weekOf} of {a.block.weeks}
            </span>
          ) : null}
          {demo ? (
            <span>· Made-up data</span>
          ) : (
            <form action={logout}>
              ·{" "}
              <button type="submit" className="label underline decoration-rule underline-offset-4 hover:!text-red">
                Sign out
              </button>
            </form>
          )}
        </div>
      </Header>

      {stravaError ? (
        <p role="alert" className="mt-6 text-center text-red">
          Strava data didn&apos;t load, so nothing shows as done right now. Reload in a minute.
        </p>
      ) : null}

      {/* On a phone: today, then the figures, the charts and the rest. */}
      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-x-16 lg:gap-y-12">
        <div className="order-1 lg:order-none lg:col-span-2">
          <Figures a={a} />
        </div>
        <Today plan={plan} a={a} readOnly={readOnly} />
        <div className="order-last space-y-14 lg:order-none lg:col-start-1">
          <section aria-labelledby="season" className="rise" style={step(4)}>
            <Heading id="season" title="Blocks and weeks" aside="Pick a week to open it" />
            <div className="mt-4">
              <BlockStrip blocks={plan.blocks} weeks={plan.weeks} a={a} selected={week} hrefFor={(w) => `${hrefFor(w)}#week`} />
            </div>
          </section>
          <Week plan={plan} a={a} week={week} hrefFor={hrefFor} readOnly={readOnly} />
          <HowItsGoing a={a} />
          <Blocks plan={plan} a={a} readOnly={readOnly} />
          <Numbers plan={plan} a={a} readOnly={readOnly} />
          <Changes changes={changes} readOnly={readOnly} />
        </div>
        <aside className="rail rise order-2 lg:order-none lg:col-start-2 lg:row-span-2 lg:row-start-2 lg:self-start" style={step(3)} aria-label="Charts">
          <div className="rail-strip relative -mx-4 flex items-start snap-x snap-mandatory scroll-px-4 gap-8 overflow-x-auto px-4 pb-2 lg:mx-0 lg:flex-col lg:items-stretch lg:gap-5 lg:overflow-visible lg:px-1 lg:pb-4">
            <div className={chart}>
              <PlanCalendar items={plan.items} a={a} hrefFor={(w) => `${hrefFor(w)}#week`} />
            </div>
            <div className={chart}>
              <PlanHours a={a} selected={week} />
            </div>
            <div className={chart}>
              <RaceProjection a={a} settings={plan.settings} />
            </div>
            <div className={chart}>
              <PlanCumulative items={plan.items} a={a} />
            </div>
            <div className={chart}>
              <LongSessions a={a} />
            </div>
            <div className={chart}>
              <Fitness a={a} />
            </div>
          </div>
        </aside>
      </div>
      <ChartTips />
      <PlanEffect weeks={a.weeks.map((w) => w.plannedMin)} finishSec={a.raceDay?.totalSec ?? null} />
    </>
  );
}

export default function PlanPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <SiteHeader current="plan" />
      <div className="training px-4 py-6 sm:px-6 sm:py-10">
        <article className="sheet relative mx-auto w-full max-w-[1200px] px-0 py-4 sm:px-12 sm:py-14 lg:px-16 lg:py-16">
          <Suspense fallback={<Header />}>
            <Body searchParams={searchParams} />
          </Suspense>
        </article>
      </div>
    </>
  );
}
