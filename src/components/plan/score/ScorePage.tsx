import { Activity, CalendarRange, ChartPie, Flag, HeartPulse, History, PaintBucket, Route, Scale, TrendingDown, TrendingUp } from "lucide-react";
import type { ReactNode } from "react";
import { FITNESS_DAYS } from "@/lib/plan/metrics";
import { HALF_LIFE, REASON, describeEntry, gapWords, signed, type ScoreDay, type ScoreReport } from "@/lib/plan/score";
import type { PlanBlock } from "@/lib/plan/types";
import { weekStartFor } from "@/lib/training/dates";
import { sportFill } from "../../training/charts/frame";
import { fmtDay, fmtShort, fmtWeekRange, sportLabel } from "../../training/format";
import { SportTag } from "../app/icons";
import { GapChart, ScoreChart } from "./ScoreChart";

/** Sessions listed under each reason. */
const SHOWN = 6;

const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
/** Behind in red, everything else in ink; the sign says it too. */
const tone = (n: number) => (n <= -0.05 ? "text-red" : "text-ink");

function Card({ title, icon, aside, children, className = "" }: { title: string; icon: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`neo-card min-w-0 px-5 py-5 sm:px-7 ${className}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="flex items-center gap-2.5 font-serif text-[1.5rem] leading-tight tracking-tight">
          <span className="neo-icon">{icon}</span>
          {title}
        </h3>
        {aside ? <span className="label">{aside}</span> : null}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Chev() {
  return (
    <span className="neo-fold shrink-0">
      <svg viewBox="0 0 12 12" aria-hidden="true" className="chev h-3 w-3">
        <path d="M4 2l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

function Stat({ label, icon, value, note, red = false }: { label: string; icon: ReactNode; value: string; note: string; red?: boolean }) {
  return (
    <div className="score-stat px-4 py-3.5">
      <p className="label flex items-center gap-1.5">
        <span className="neo-icon">{icon}</span>
        {label}
      </p>
      <p className={`num mt-2 text-[1.7rem] leading-none ${red ? "text-red" : ""}`}>{value}</p>
      <p className="mt-2 text-[0.98rem] leading-snug text-ink-soft">{note}</p>
    </div>
  );
}

/** The one thing that explains most of the distance to the plan. */
function mainReason(r: ScoreReport): string {
  const top = r.reasons.find((x) => Math.sign(x.points) === Math.sign(r.gap));
  if (Math.abs(r.gap) < 0.5 || !top) return "What you did and what was planned come out about even.";
  const first = top.from[0];
  return `Biggest reason: ${REASON[top.kind].toLowerCase()}, ${signed(top.points)}. The one that counts most is ${first.title} on ${fmtDay(first.date)}.`;
}

function Hero({ r }: { r: ScoreReport }) {
  return (
    <section aria-label="Filippo Score now" className="neo-card grid gap-6 px-5 py-6 sm:px-8 sm:py-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] lg:items-center">
      <div>
        <p className="label flex items-center gap-1.5">
          <span className="neo-icon">
            <Activity />
          </span>
          Estimated fitness, right now
        </p>
        <p className="num mt-2 text-[4.6rem] leading-[0.9] tracking-tight text-red sm:text-[6rem]">{r.now.toFixed(1)}</p>
        <p className="mt-3 font-serif text-[1.45rem] leading-tight">{cap(gapWords(r.gap))}</p>
        <p className="mt-1.5 max-w-[30rem] text-[1.05rem] leading-snug text-ink-soft">{mainReason(r)}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Last 7 days" icon={r.weekChange < 0 ? <TrendingDown /> : <TrendingUp />} value={signed(r.weekChange)} red={r.weekChange <= -0.05} note={`From ${(r.now - r.weekChange).toFixed(1)} a week ago`} />
        <Stat label="Against the plan" icon={<Scale />} value={signed(r.gap)} red={r.gap <= -0.05} note={`${r.planNow.toFixed(1)} if you had done it exactly`} />
        <Stat label="On race day" icon={<Flag />} value={`~${Math.round(r.raceDay.likely)}`} note={`${Math.round(r.raceDay.every)} with every session. Peaks near ${Math.round(r.peak.score)} on ${fmtShort(r.peak.date)}, then the taper trades points for fresh legs`} />
      </div>
    </section>
  );
}

function Key({ children, line }: { children: ReactNode; line: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg viewBox="0 0 22 8" className="h-2 w-[22px]" aria-hidden="true">
        {line}
      </svg>
      {children}
    </span>
  );
}

/** From the plan's score to his, one step per reason. Each step opens to its sessions. */
function Steps({ r }: { r: ScoreReport }) {
  const reasons = r.reasons.filter((x) => Math.abs(x.points) >= 0.05);
  // Losses first, then gains, so it reads as down and back up.
  const steps = [...reasons.filter((x) => x.points < 0), ...reasons.filter((x) => x.points > 0)].reduce<{ x: (typeof reasons)[number]; from: number; to: number }[]>((all, x) => {
    const from = all.at(-1)?.to ?? r.planNow;
    return [...all, { x, from, to: from + x.points }];
  }, []);
  const all = [r.planNow, r.now, ...steps.map((s) => s.to)];
  const pad = Math.max(0.5, (Math.max(...all) - Math.min(...all)) * 0.06);
  const lo = Math.min(...all) - pad;
  const hi = Math.max(...all) + pad;
  const at = (v: number) => ((v - lo) / (hi - lo)) * 100;
  const mark = (v: number, color: string) => <span className="absolute inset-y-0 w-[3px] -translate-x-1/2 rounded-full" style={{ left: `${at(v)}%`, background: color }} />;
  const row = "grid grid-cols-[minmax(0,1fr)_3.4rem] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[13rem_minmax(0,1fr)_3.4rem]";
  const track = "relative block h-5 max-sm:order-last max-sm:col-span-2";
  return (
    <div>
      <div className={row}>
        <span className="pl-[2.1rem] text-[1.08rem]">Plan, done exactly</span>
        <span className={track}>{mark(r.planNow, "var(--ink)")}</span>
        <span className="num text-right">{r.planNow.toFixed(1)}</span>
      </div>
      {steps.map(({ x, from, to }) => (
        <details key={x.kind} className="score-fold border-t border-rule py-2 first-of-type:mt-2">
          <summary className={row}>
            <span className="flex items-center gap-2 text-[1.08rem]">
              <Chev />
              {REASON[x.kind]}
            </span>
            <span className={track}>
              <span className="absolute inset-y-0.5 rounded-[4px]" style={{ left: `${at(Math.min(from, to))}%`, width: `${Math.max(0.6, at(Math.max(from, to)) - at(Math.min(from, to)))}%`, background: x.points < 0 ? "var(--red)" : "var(--ink)" }} />
            </span>
            <span className={`num text-right ${tone(x.points)}`}>{signed(x.points)}</span>
          </summary>
          <ul className="mb-1 mt-2 space-y-1.5 pl-[2.1rem]">
            {x.from.slice(0, SHOWN).map((f) => (
              <li key={`${f.date}${f.sport}`} className="flex items-center gap-2.5 text-[1rem]">
                <SportTag sport={f.sport} />
                <span className="min-w-0 flex-1 leading-snug">
                  {f.title} <span className="text-ink-soft">{fmtDay(f.date)}</span>
                </span>
                <span className="num text-[0.9rem]">{signed(f.points, 2)}</span>
              </li>
            ))}
            {x.from.length > SHOWN ? <li className="text-[0.98rem] text-ink-soft">and {x.from.length - SHOWN} smaller</li> : null}
          </ul>
        </details>
      ))}
      <div className={`${row} border-t border-rule pt-2`}>
        <span className="pl-[2.1rem] text-[1.08rem] font-bold">You</span>
        <span className={track}>{mark(r.now, "var(--red)")}</span>
        <span className="num text-right font-bold">{r.now.toFixed(1)}</span>
      </div>
      <p className="mt-4 text-[1rem] leading-snug text-ink-soft">
        These are the points still in your score today. A miss hurts less as it gets older, so an old one fades on its own. Longer means more time or distance; harder means a higher heart rate than the plan expects.
      </p>
    </div>
  );
}

/** Each sport's part of the score, with where the plan would have it. */
function Sports({ r }: { r: ScoreReport }) {
  const max = Math.max(...r.bySport.flatMap((s) => [s.now, s.plan, s.raceDay]));
  const pct = (v: number) => `${(v / max) * 100}%`;
  return (
    <>
      <ul className="space-y-5">
        {r.bySport.map((s) => (
          <li key={s.sport}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <span className="flex items-center gap-2.5">
                <SportTag sport={s.sport} />
                <span className="num text-[1.35rem] leading-none">{s.now.toFixed(1)}</span>
              </span>
              <span className="num text-[0.86rem] text-ink-soft">
                {signed(s.now - s.weekAgo)} this week, {signed(s.now - s.plan)} against plan
              </span>
            </div>
            <div className="neo-well relative mt-2 h-4 !rounded-full p-[3px]">
              <span className="relative block h-full">
                <span className="absolute inset-y-0 left-0 rounded-full opacity-25" style={{ width: pct(s.raceDay), background: sportFill[s.sport] }} />
                <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: pct(s.now), background: sportFill[s.sport] }} />
                <span className="absolute -inset-y-1.5 w-[3px] -translate-x-1/2 rounded-full bg-ink shadow-[0_0_0_2px_var(--surface)]" style={{ left: pct(s.plan) }} />
              </span>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-[1rem] leading-snug text-ink-soft">
        Solid is now, faded is where race day likely lands, and the dark tick is the plan done exactly. The three add up to your score.
      </p>
    </>
  );
}

function Next({ r, hrefFor }: { r: ScoreReport; hrefFor: (date: string) => string }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-4">
        <Stat label="Do it all" icon={<TrendingUp />} value={r.next.all.toFixed(1)} note={`${signed(r.next.all - r.now)} by ${fmtShort(r.next.until)}`} />
        <Stat label="Do nothing" icon={<TrendingDown />} value={r.next.none.toFixed(1)} red note={`${signed(r.next.none - r.now)} by ${fmtShort(r.next.until)}`} />
      </div>
      {r.next.sessions.length ? (
        <ul className="mt-4">
          {r.next.sessions.map((s, i) => (
            <li key={i} className="flex items-center gap-2.5 border-b border-rule py-1.5 last:border-0">
              <SportTag sport={s.sport} />
              <a href={hrefFor(s.date)} className="min-w-0 flex-1 text-[1.05rem] leading-snug">
                {s.title} <span className="day-link">{fmtDay(s.date)}</span>
              </a>
              <span className="num text-[0.95rem]">{signed(s.points)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

function Bucket({ r }: { r: ScoreReport }) {
  const level = 128 - 74 * Math.min(1, r.now / Math.max(r.now, r.peak.score, 1));
  return (
    <svg viewBox="0 0 240 170" className="mx-auto block w-full max-w-[17rem]" role="img" aria-label={`A bucket holding ${r.now.toFixed(1)} points. Sessions pour in, and ${r.leak.toFixed(1)} leaks out each night.`}>
      <defs>
        <clipPath id="score-bucket">
          <path d="M57 48 L71 128 Q72 132 76 132 L134 132 Q138 132 139 128 L153 48 Z" />
        </clipPath>
      </defs>
      <g clipPath="url(#score-bucket)">
        <rect x="50" y="48" width="110" height="90" fill="var(--shade)" />
        <rect x="50" y={level} width="110" height="90" fill="var(--red)" fillOpacity="0.85" />
      </g>
      <path d="M57 48 L71 128 Q72 132 76 132 L134 132 Q138 132 139 128 L153 48" fill="none" stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" />
      {[86, 105, 124].map((x, i) => (
        <path key={x} d={`M${x} ${14 + i * 5} q-6 9 0 12 q6 -3 0 -12`} fill="var(--red)" />
      ))}
      <path d="M142 124 q14 2 16 16" fill="none" stroke="var(--red)" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="4 4" />
      <text x="138" y="24" fontSize="11">
        sessions in
      </text>
      <text x="105" y={Math.min(120, level + 26)} fontSize="17" textAnchor="middle" style={{ fill: "#fff", fontWeight: 700 }}>
        {r.now.toFixed(1)}
      </text>
      <text x="236" y="158" fontSize="11" textAnchor="end">
        {signed(-r.leak)} a night
      </text>
    </svg>
  );
}

function How({ r }: { r: ScoreReport }) {
  return (
    <div className="grid items-center gap-5 sm:grid-cols-[13rem_minmax(0,1fr)] chart">
      <Bucket r={r} />
      <div className="space-y-3 text-[1.06rem] leading-snug">
        <p>Your score is a bucket with a small hole. Every swim, ride and run pours some in: longer and harder sessions pour more.</p>
        <p>
          Each night 1/{FITNESS_DAYS} of what is in there leaks out. So a fuller bucket leaks faster, and the same easy week that lifted you in November only holds you level later on. Half of any session is gone after about {HALF_LIFE} days.
        </p>
        <p>
          At {r.now.toFixed(1)}, staying level takes about as much as <strong>{Math.round(r.holdRunMin)} minutes of easy running a day</strong>. More than that and you climb.
        </p>
        <p className="text-ink-soft">Going down is not always bad. Recovery weeks and the taper drop it on purpose, because you race on fitness minus tiredness. Lifting does not count here. It is an estimate from time and heart rate, not a lab test.</p>
      </div>
    </div>
  );
}

function Day({ d, today, hrefFor }: { d: ScoreDay; today: string; hrefFor: (date: string) => string }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 border-t border-rule py-3 sm:grid-cols-[7rem_minmax(0,1fr)_3.6rem_3.6rem]">
      <a href={hrefFor(d.date)} className="day-link justify-self-start text-[1.05rem]">
        {d.date === today ? "Today, so far" : fmtDay(d.date)}
      </a>
      <ul className="space-y-1.5 max-sm:order-last max-sm:col-span-2">
        {d.entries.map((e) => (
          <li key={e.sport} className="flex items-start gap-2.5">
            <SportTag sport={e.sport} className="mt-[0.2rem]" />
            <span className="min-w-0 flex-1 text-[1.05rem] leading-snug">
              {e.title} <span className={e.verdict === "missed" || e.verdict === "skipped" || e.verdict === "unrecorded" ? "text-red" : "text-ink-soft"}>{describeEntry(e)}</span>
            </span>
            <span className="num text-[0.9rem]">{e.points > 0 ? signed(e.points) : "0"}</span>
          </li>
        ))}
        <li className="flex items-baseline gap-2.5 text-[0.98rem] text-ink-soft">
          <span className="flex-1">{d.entries.length ? (d.fade ? "Leaked overnight" : "Tonight's leak is still to come") : d.fade ? "No swim, ride or run. Leaked overnight" : "Nothing done yet"}</span>
          <span className="num text-[0.9rem]">{d.fade ? signed(d.fade) : ""}</span>
        </li>
      </ul>
      <span className={`num text-right max-sm:hidden ${tone(d.change)}`}>{signed(d.change)}</span>
      <span className="num text-right font-bold">
        <span className={`mr-3 font-normal sm:hidden ${tone(d.change)}`}>{signed(d.change)}</span>
        {d.score.toFixed(1)}
      </span>
    </li>
  );
}

/** Every day and what it did to the score, folded by week. */
function Log({ r, hrefFor }: { r: ScoreReport; hrefFor: (date: string) => string }) {
  const weeks = [...new Set(r.log.map((d) => d.week))].map((week) => ({ week, days: r.log.filter((d) => d.week === week) }));
  if (!weeks.length) return <p className="text-ink-soft">It starts on day 1 of training.</p>;
  return (
    <div>
      {weeks.map(({ week, days }, i) => {
        const change = days.reduce((n, d) => n + d.change, 0);
        const lost = days.flatMap((d) => d.entries).filter((e) => e.verdict === "missed" || e.verdict === "skipped" || e.verdict === "unrecorded").length;
        return (
          <details key={week} open={i === 0} className="score-fold border-b border-rule last:border-0">
            <summary className="flex items-center gap-3 py-3">
              <Chev />
              <span className="min-w-0 flex-1 text-[1.15rem] leading-snug">
                Week {week} <span className="text-ink-soft">{fmtWeekRange(weekStartFor(week))}</span>
                {lost ? <span className="text-[1rem] text-red max-sm:block sm:ml-3">{lost} missed</span> : null}
              </span>
              <span className={`num ${tone(change)}`}>{signed(change)}</span>
              <span className="num w-12 text-right font-bold">{days[0].score.toFixed(1)}</span>
            </summary>
            <ul className="mb-2 sm:pl-[2.35rem]">
              {days.map((d) => (
                <Day key={d.date} d={d} today={r.today} hrefFor={hrefFor} />
              ))}
            </ul>
          </details>
        );
      })}
    </div>
  );
}

/** The page of the Filippo Score: where it is, why, where it is going, and a log of every point. */
export function ScorePage({ r, blocks, hrefFor }: { r: ScoreReport; blocks: PlanBlock[]; hrefFor: (date: string) => string }) {
  const summary = `Filippo Score by day: ${r.now.toFixed(1)} now, ${gapWords(r.gap)}. Likely ${Math.round(r.raceDay.likely)} on race day, ${Math.round(r.raceDay.every)} with every session from here. ${r.bySport.map((s) => `${sportLabel[s.sport]} ${s.now.toFixed(1)}`).join(", ")}.`;
  return (
    <section aria-labelledby="score-title" className="space-y-6">
      <h2 id="score-title" className="flex items-center gap-3 font-serif text-[2rem] leading-none tracking-tight sm:text-[2.6rem]">
        <HeartPulse aria-hidden="true" className="h-8 w-8 text-red sm:h-9 sm:w-9" />
        Filippo Score
      </h2>
      <Hero r={r} />
      <figure className="neo-card chart px-4 py-5 sm:px-7" aria-label="Filippo Score to race day">
        <figcaption className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-3">
          <span className="flex items-center gap-2.5 font-serif text-[1.5rem] leading-tight tracking-tight">
            <span className="neo-icon">
              <Route />
            </span>
            You against the plan
          </span>
          <span className="flex flex-wrap gap-x-5 gap-y-1.5 text-[1rem]">
            <Key line={<path d="M0 4H22" stroke="var(--red)" strokeWidth="2.5" />}>What you did</Key>
            <Key line={<path d="M0 4H22" stroke="var(--ink)" strokeWidth="1.5" strokeOpacity="0.75" />}>The plan, done exactly</Key>
            <Key line={<path d="M0 4H22" stroke="var(--red)" strokeWidth="2" strokeDasharray="4 4" />}>Likely from here</Key>
            <Key line={<path d="M0 4H22" stroke="var(--red)" strokeWidth="1" strokeOpacity="0.45" />}>Every session from here</Key>
          </span>
        </figcaption>
        <p className="sr-only">{summary}</p>
        <ScoreChart r={r} blocks={blocks} width={1180} height={380} className="mt-4 hidden w-full sm:block" />
        <ScoreChart r={r} blocks={blocks} width={340} height={240} className="mt-4 block w-full sm:hidden" />
        <p className="mt-5 font-serif text-[1.2rem] leading-tight">How far from the plan</p>
        <GapChart r={r} width={1180} height={130} className="mt-2 hidden w-full sm:block" />
        <GapChart r={r} width={340} height={96} className="mt-2 block w-full sm:hidden" />
        <p className="mt-3 text-[1rem] leading-snug text-ink-soft">
          The flat line is the plan done exactly, as it is written now: above it you are ahead, below it behind. Faded is where it likely goes. Likely keeps the share of each sport you did in the last four weeks.
        </p>
      </figure>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-2">
        <Card title="Why you and the plan differ" icon={<Scale />} aside={gapWords(r.gap)}>
          <Steps r={r} />
        </Card>
        <Card title="What it is made of" icon={<ChartPie />} aside={`${r.now.toFixed(1)} points`}>
          <Sports r={r} />
        </Card>
        <Card title="The next seven days" icon={<CalendarRange />} aside="What each session adds">
          <Next r={r} hrefFor={hrefFor} />
        </Card>
        <Card title="How it works" icon={<PaintBucket />}>
          <How r={r} />
        </Card>
      </div>
      <Card title="Every point, day by day" icon={<History />} aside="Change, then score">
        <Log r={r} hrefFor={hrefFor} />
      </Card>
    </section>
  );
}
