import { ChevronLeft, ChevronRight, Clock, Flag, ListChecks } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { RACE_DAY, TRAINING_START, addDays, eachDay, inWindow, weekStartOf } from "@/lib/training/dates";
import { bucketOf, type Activity } from "@/lib/training/types";
import { fmtDay, fmtHM, fmtSportTotal } from "./format";
import { sportFill } from "./charts/frame";
import { SportIcon, pillLabel, pillText } from "./SportPill";

const MONTH = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const nameOf = (month: string) => MONTH.format(new Date(`${month}-01T00:00:00Z`));

/** "2026-12" moved by whole months. */
function shift(month: string, by: number): string {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return d.toISOString().slice(0, 7);
}

/** The month to show for a `?month=` value: between the first training month and this one, else this one. */
export function monthShown(param: string | undefined, today: string): string {
  const first = TRAINING_START.slice(0, 7);
  const last = today < TRAINING_START ? first : today > RACE_DAY ? RACE_DAY.slice(0, 7) : today.slice(0, 7);
  return param && /^\d{4}-(0[1-9]|1[0-2])$/.test(param) && param >= first && param <= last ? param : last;
}

function Step({ month, dir, href }: { month: string; dir: "prev" | "next"; href: string | null }) {
  const Icon = dir === "prev" ? ChevronLeft : ChevronRight;
  const cls = "pill pill-ghost !h-9 !px-2.5";
  if (!href) {
    return (
      <span aria-hidden="true" className={`${cls} pointer-events-none opacity-40`}>
        <Icon />
      </span>
    );
  }
  return (
    <Link href={href} scroll={false} className={cls} aria-label={nameOf(month)} title={nameOf(month)}>
      <Icon aria-hidden="true" />
    </Link>
  );
}

/** One month of what he did, a chip per session. Each chip opens its day in the week list. */
export function Month({
  month,
  activities,
  today,
  links,
  hrefFor,
}: {
  month: string;
  activities: Activity[];
  today: string;
  /** Feed link per trained day. */
  links: Map<string, string>;
  hrefFor: (month: string) => string;
}) {
  const first = `${month}-01`;
  const last = addDays(`${shift(month, 1)}-01`, -1);
  const byDay = new Map<string, Activity[]>();
  for (const a of activities) byDay.set(a.date, [...(byDay.get(a.date) ?? []), a]);
  const inMonth = activities.filter((a) => a.date.startsWith(month));
  const prev = shift(month, -1);
  const next = shift(month, 1);

  return (
    <section aria-labelledby="month-title">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h2 id="month-title" className="font-serif text-[1.7rem] leading-none tracking-tight sm:text-[2rem]">
          {nameOf(month)}
        </h2>
        <div className="flex items-center gap-2">
          <Step month={prev} dir="prev" href={monthShown(prev, today) === prev ? hrefFor(prev) : null} />
          <Step month={next} dir="next" href={monthShown(next, today) === next ? hrefFor(next) : null} />
        </div>
      </div>
      <p className="label mt-3 flex flex-wrap items-center gap-x-5 gap-y-1">
        <span className="inline-flex items-center gap-1.5">
          <ListChecks aria-hidden="true" className="ico" />
          {inMonth.length} {inMonth.length === 1 ? "session" : "sessions"}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Clock aria-hidden="true" className="ico" />
          {fmtHM(inMonth.reduce((n, a) => n + a.movingTimeSec, 0))}
        </span>
      </p>

      <div className="mt-5 grid grid-cols-7 gap-1 sm:gap-1.5">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <span key={d} aria-hidden="true" className="label pb-1 text-center max-sm:!text-[0.62rem] max-sm:!tracking-normal">
            {d}
          </span>
        ))}
        {eachDay(weekStartOf(first), addDays(weekStartOf(last), 6)).map((d) => {
          if (!inWindow(d)) return <span key={d} className="month-off" />;
          const sessions = (byDay.get(d) ?? []).slice().sort((a, b) => a.startLocal.localeCompare(b.startLocal));
          return (
            <div key={d} className="month-day" data-today={d === today || undefined} data-out={!d.startsWith(month) || undefined}>
              <span className="flex items-center justify-between">
                <time dateTime={d} className={`num text-[0.85rem] leading-none ${d === today ? "font-bold text-red" : "text-ink-soft"}`}>
                  {Number(d.slice(8))}
                </time>
                {d === RACE_DAY ? <Flag aria-label="Race day" className="ico" /> : null}
              </span>
              <span className="mt-1.5 flex flex-col gap-1">
                {sessions.map((a) => {
                  const sport = bucketOf(a.sport);
                  const size = fmtSportTotal(sport, { timeSec: a.movingTimeSec, distanceM: a.distanceM });
                  return (
                    <a
                      key={a.id}
                      href={links.get(d)}
                      className="cal-day month-chip"
                      style={{ "--c": sportFill[sport], "--on": pillText[sport] } as CSSProperties}
                      aria-label={`${pillLabel[sport]}, ${size}, ${fmtDay(d)}: ${a.name}`}
                      title={a.name}
                    >
                      <SportIcon sport={sport} className="h-3 w-3" />
                      <span className="num hidden truncate text-[0.68rem] leading-none sm:inline">{size}</span>
                    </a>
                  );
                })}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
