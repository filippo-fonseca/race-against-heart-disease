import { CalendarDays, ChevronRight, Clock, Gauge, HeartPulse, MapPin, Ruler, type LucideIcon } from "lucide-react";
import type { CSSProperties } from "react";
import { totalsBySport } from "@/lib/training/aggregate";
import { dayNumber } from "@/lib/training/dates";
import { SPORTS, bucketOf, type Activity } from "@/lib/training/types";
import { fmtClock, fmtDay, fmtHM, fmtKm, fmtPace, fmtSportTotal, fmtWeekRange } from "./format";
import { dayAnchor, type FeedWeek } from "./model";
import { Photos } from "./Photos";
import { SessionTrace } from "./SessionGraph";
import { sportFill } from "./charts/frame";
import { SportIcon, SportPill, pillLabel } from "./SportPill";
import { StravaLink } from "./StravaLink";

const step = (i: number) => ({ "--i": i }) as CSSProperties;

interface Stat {
  icon: LucideIcon;
  value: string;
  unit?: string;
  label: string;
}

/**
 * Two to four headline figures per card, following the stats rule: swims and
 * runs lead with distance, rides and lifts lead with time. A ride shows its
 * distance only when Strava recorded one (indoor rides have none).
 */
export function activityStats(a: Activity): Stat[] {
  const sport = bucketOf(a.sport);
  const time: Stat = { icon: Clock, value: fmtHM(a.movingTimeSec), label: "Time" };
  const km: Stat | null = a.distanceM > 0 ? { icon: Ruler, value: fmtKm(a.distanceM, sport), unit: "km", label: "Distance" } : null;
  const pace = fmtPace(a.movingTimeSec, a.distanceM, sport);
  const hr: Stat | null = a.avgHr ? { icon: HeartPulse, value: String(Math.round(a.avgHr)), unit: "bpm", label: "Avg HR" } : null;
  // No average power: without a power meter Strava only estimates watts, so the site leaves them out.

  let stats: (Stat | null)[];
  if (sport === "swim") stats = [km, time, pace ? { icon: Gauge, value: pace, unit: "/100m", label: "Pace" } : null, hr];
  else if (sport === "run") stats = [km, time, pace ? { icon: Gauge, value: pace, unit: "/km", label: "Pace" } : null, hr];
  else if (sport === "bike") stats = [time, km, hr];
  else stats = [time, hr];
  return stats.filter((s): s is Stat => s !== null).slice(0, 4);
}

function ActivityCard({ a }: { a: Activity }) {
  const stats = activityStats(a);
  return (
    <li className="activity-card overflow-hidden rounded-2xl bg-paper" style={{ "--c": sportFill[bucketOf(a.sport)] } as CSSProperties}>
      <article aria-label={a.name} className="px-4 pb-4 pt-4 sm:px-6 sm:pb-5 sm:pt-5">
        <div className="flex items-center justify-between gap-3">
          <SportPill sport={a.sport} />
          <StravaLink id={a.id} name={a.name} />
        </div>
        <h4 className="mt-2 font-serif text-[1.3rem] leading-snug text-ink sm:text-[1.4rem]">{a.name}</h4>
        <p className="mt-1.5 line-clamp-2 text-[0.98rem] leading-snug text-ink-soft" title={a.description ?? undefined}>
          <span className="num text-[0.82rem]">{fmtClock(a.startLocal)}</span>
          {a.trace?.place ? (
            <>
              <span aria-hidden="true"> · </span>
              <span className="whitespace-nowrap">
                <MapPin className="ico mr-1 inline !h-3.5 !w-3.5 align-[-0.15em]" aria-hidden="true" />
                {a.trace.place}
              </span>
            </>
          ) : null}
          {a.description ? (
            <>
              <span aria-hidden="true"> · </span>
              <span className="font-serif italic">{a.description}</span>
            </>
          ) : null}
        </p>
        {stats.length > 0 ? (
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="flex min-w-0 flex-col-reverse">
                <dt className="label mt-1.5 flex items-center gap-1.5">
                  <s.icon aria-hidden="true" className="ico !h-3.5 !w-3.5" />
                  {s.label}
                </dt>
                <dd className="num truncate text-[1.45rem] leading-none text-ink sm:text-[1.6rem]">
                  {s.value}
                  {s.unit ? <span className="ml-1 text-[0.8rem] text-ink-soft">{s.unit}</span> : null}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
        <SessionTrace trace={a.trace} sport={bucketOf(a.sport)} />
      </article>
      <Photos photos={a.photos} alt={`${a.name}, ${fmtDay(a.date)}`} />
    </li>
  );
}

/** What a week held, one icon and total per sport trained, for its toggle. */
function WeekSports({ week }: { week: FeedWeek }) {
  const totals = totalsBySport(week.days.flatMap((d) => d.activities));
  return (
    <span className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      {SPORTS.filter((s) => totals[s].timeSec > 0).map((s) => (
        <span key={s} className="num inline-flex items-center gap-1.5 whitespace-nowrap text-[0.85rem] text-ink-soft">
          <SportIcon sport={s} style={{ color: sportFill[s] }} />
          <span className="sr-only">{pillLabel[s]}</span>
          {fmtSportTotal(s, totals[s])}
        </span>
      ))}
    </span>
  );
}

/**
 * The feed: one toggle per week, newest first, with the newest open. A closed
 * week still says its dates, hours and sport totals. Inside, one card per
 * activity under quiet day headers ("Day 8 · Sun, Nov 8"); days with nothing
 * logged are simply absent. Each week is a `data-week-section` the ScrollSpy
 * watches, and DayJump opens a week when a calendar day inside it is picked.
 */
export function Log({ weeks, today }: { weeks: FeedWeek[]; today: string }) {
  return (
    <div className="space-y-4">
      {weeks.map((w, wi) => (
        <details
          key={w.week}
          open={wi === 0}
          data-week-section={w.week}
          data-week-label={`Week ${w.week} · ${fmtWeekRange(w.weekStart)}`}
          className={`week scroll-mt-24 ${wi < 4 ? "rise" : ""}`}
          style={step(4 + wi)}
        >
          <summary className="week-head">
            <span className="week-fold">
              <ChevronRight aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                <h2 className="whitespace-nowrap font-serif text-[1.15rem] leading-tight text-ink sm:text-[1.3rem]">
                  Week {w.week}
                  <span className="ml-2 text-[0.92rem] text-ink-soft sm:text-[1.05rem]">{fmtWeekRange(w.weekStart)}</span>
                </h2>
                <span className="num inline-flex items-center gap-1 text-[0.85rem] text-ink sm:gap-1.5 sm:text-[1rem]">
                  <Clock aria-hidden="true" className="ico max-sm:!h-3.5 max-sm:!w-3.5" />
                  {fmtHM(w.totalSec)}
                </span>
              </span>
              <span className="mt-2 block">
                <WeekSports week={w} />
              </span>
            </span>
          </summary>
          <div className="space-y-8 pb-6 pt-6">
            {w.days.map((d) => {
              const isToday = d.date === today;
              return (
                <div key={d.date} id={dayAnchor(d.date)} className="cal-target scroll-mt-28">
                  <h3 className={`label flex items-center gap-2 ${isToday ? "!text-red" : "!text-ink"}`}>
                    <CalendarDays aria-hidden="true" className="ico" />
                    <span>
                      Day {dayNumber(d.date)} · <time dateTime={d.date}>{fmtDay(d.date)}</time>
                      {isToday ? " · Today" : ""}
                    </span>
                  </h3>
                  <ul className="mt-3 space-y-4">
                    {d.activities.map((a) => (
                      <ActivityCard key={a.id} a={a} />
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </details>
      ))}
    </div>
  );
}
