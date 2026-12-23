"use client";

import { ArrowRight, BedDouble, ChartLine, Moon, Sun, Sunrise, Trophy } from "lucide-react";
import { fmtDistance, fmtPlanDay, fmtPlanMin, fmtRaceTime } from "@/lib/plan/describe";
import type { Recorded } from "@/lib/plan/schedule";
import { RACE_DAY, TRAINING_START, addDays, daysBetween, weekNumber } from "@/lib/training/dates";
import { SPORTS } from "@/lib/training/types";
import { fmtHM } from "../../training/format";
import { SportIcon, SportTag } from "./icons";
import { AddItem, AddNote, NoteCard } from "../Editors";
import { ItemCard } from "../ItemCard";
import { dayViews, weekDates } from "../views";
import { Check, Stepper, Widget, sizeOf, sportVar } from "./bits";
import { FinishLine } from "../charts/FinishLine";
import { usePlan } from "./context";
import { WeekWidget } from "./WeekWidget";

const WEEKDAY = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" });
const LONG = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
const at = (date: string) => new Date(`${date}T00:00:00Z`);

/** Seven days to hop between, with a dot per planned sport. */
function DayStrip({ date }: { date: string }) {
  const { a, items, go } = usePlan();
  return (
    <div className="neo-well mt-5 grid grid-cols-7 gap-1 p-1.5" role="group" aria-label="Days of this week">
      {weekDates(weekNumber(date)).map((d) => {
        const its = items.filter((i) => i.date === d);
        const sports = SPORTS.filter((s) => its.some((i) => i.sport === s));
        return (
          <button key={d} type="button" className="day-key" aria-pressed={d === date} aria-label={`${fmtPlanDay(d)}, ${its.length} planned`} onClick={() => go("day", d)}>
            <span className={`label !text-[0.68rem] ${d === a.today && d !== date ? "!text-red" : ""}`}>{fmtPlanDay(d).slice(0, 3)}</span>
            <span className={`num text-[1.1rem] leading-none ${d === a.today ? "font-bold" : ""} ${d === a.today && d !== date ? "text-red" : ""}`}>{Number(d.slice(8))}</span>
            <span className="flex h-3 gap-[3px]">
              {sports.map((s) => (
                <span key={s} className="day-key-sport" style={sportVar(s)}>
                  <SportIcon sport={s} className="h-3 w-3" />
                </span>
              ))}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Recorded that day and linked to none of its sessions. */
export function Extra({ date }: { date: string }) {
  const { a, acts, items } = usePlan();
  const holders = (x: Recorded) => items.filter((i) => a.links.get(i.id)?.includes(x.id));
  const extra = acts.filter((x) => x.date === date).map((x) => ({ x, held: holders(x) })).filter(({ held }) => !held.some((i) => i.date === date));
  if (extra.length === 0) return null;
  return (
    <ul className="mt-3 space-y-1.5">
      {extra.map(({ x, held }) => (
        <li key={x.id} className="flex flex-wrap items-center gap-2 text-[1.02rem] text-ink-soft">
          <Check className="h-3.5 w-3.5 text-red" />
          Also did
          <SportTag sport={x.sport} />
          <span className="num text-[0.85rem]">{[x.m > 0 && x.sport !== "strength" ? fmtDistance(x.sport, x.m) : null, fmtPlanMin(x.min)].filter(Boolean).join(" in ")}</span>
          {held.length ? <span>for {held[0].title}, {fmtPlanDay(held[0].date)}</span> : null}
        </li>
      ))}
    </ul>
  );
}

export function DayView() {
  const { plan, a, items, acts, date, go, readOnly } = usePlan();
  const views = dayViews(items, a, acts, date);
  const doneCount = views.filter((v) => v.state === "done").length;
  const total = views.reduce((n, v) => n + (v.item.minutes ?? 0), 0);
  const notes = plan.notes.filter((n) => n.date === date);
  const isToday = date === a.today;
  const away = daysBetween(a.today, date);
  const when = isToday ? "Today" : away === 1 ? "Tomorrow" : away === -1 ? "Yesterday" : away > 0 ? `In ${away} days` : `${-away} days ago`;
  // The first thing still to do is the one he came to read.
  const openId = views.find((v) => v.state === "today" || v.state === "planned")?.item.id;
  const next = addDays(date, 1);
  const nextItems = items.filter((i) => i.date === next).sort((x, y) => x.position - y.position);
  const latest = plan.notes.filter((n) => n.kind === "briefing" && n.date < date).sort((x, y) => y.date.localeCompare(x.date))[0];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-10">
      <section aria-labelledby="day-title">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div>
            <p className={`label flex items-center gap-1.5 ${isToday ? "!text-red" : ""}`}>
              {isToday ? <Sun aria-hidden="true" className="h-3.5 w-3.5" /> : null}
              {when}
            </p>
            <h2 id="day-title" className="mt-1 font-serif text-[2rem] leading-none tracking-tight sm:text-[2.6rem]">
              {WEEKDAY.format(at(date))}, <span className="whitespace-nowrap">{LONG.format(at(date))}</span>
            </h2>
            <p className="mt-2.5 text-[1.08rem] text-ink-soft">
              {date === RACE_DAY ? "Race day. " : ""}
              {views.length ? `${views.length} ${views.length === 1 ? "session" : "sessions"}, ${fmtHM(total * 60)} planned. ${doneCount ? `${doneCount} of ${views.length} done.` : ""}` : "Rest day. Nothing planned."}
            </p>
          </div>
          <Stepper
            what="day"
            prev={date > TRAINING_START ? () => go("day", addDays(date, -1)) : null}
            next={date < RACE_DAY ? () => go("day", next) : null}
            today={() => go("day", a.today)}
            atToday={isToday}
          />
        </div>
        <DayStrip date={date} />

        {views.length ? (
          <ul className="mt-6 space-y-4">
            {views.map((v) => (
              <ItemCard key={`${v.item.id}-${v.item.status}`} view={v} big startOpen={v.item.id === openId} />
            ))}
          </ul>
        ) : null}
        <Extra date={date} />
        {notes.length ? (
          <div className="mt-6 space-y-5">
            {notes.map((n) => (
              <NoteCard key={`${n.id}-${n.version}`} note={n} readOnly={readOnly} />
            ))}
          </div>
        ) : null}
        {readOnly ? null : (
          <div className="mt-4 flex flex-wrap gap-2" key={date}>
            <AddItem date={date} />
            <AddNote date={date} />
          </div>
        )}
      </section>

      <aside aria-label="Widgets" className="space-y-6">
        <WeekWidget week={weekNumber(date)} />
        {next <= RACE_DAY ? (
          <Widget id="next" icon={<Sunrise />} title={isToday ? "Tomorrow" : "The day after"} aside={fmtPlanDay(next)}>
            {nextItems.length ? (
              <ul className="space-y-2.5">
                {nextItems.map((i) => (
                  <li key={i.id} className="flex items-start gap-2.5">
                    <SportTag sport={i.sport} className="mt-1" />
                    <span className="min-w-0 flex-1 text-[1.05rem] leading-snug">
                      {i.title} <span className="num text-[0.82rem] text-ink-soft">{sizeOf(i)[0]}</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="flex items-center gap-2 text-[1.05rem]">
                <BedDouble aria-hidden="true" className="h-4 w-4 text-red" />
                Rest day.
              </p>
            )}
            <button type="button" className="neo-btn mt-4 px-3.5" onClick={() => go("day", next)}>
              Open {isToday ? "tomorrow" : fmtPlanDay(next)}
              <ArrowRight aria-hidden="true" />
            </button>
          </Widget>
        ) : null}
        {latest ? (
          <Widget id="briefing" icon={<Moon />} title="Last briefing" aside={fmtPlanDay(latest.date)}>
            <NoteCard key={`${latest.id}-${latest.version}`} note={latest} readOnly={readOnly} plain />
          </Widget>
        ) : null}
        {a.raceDay ? (
          <Widget id="finish" className="ember" icon={<Trophy />} title="Projected finish">
            <div className="flex items-end justify-between gap-4">
              <p>
                <span className="num block text-[2.2rem] leading-none">~{fmtRaceTime(a.raceDay.totalSec)}</span>
                <span className="mt-1.5 block text-[1rem] leading-none text-ink-soft">on race day</span>
              </p>
              <p className="text-right">
                <span className="num block text-[1.5rem] leading-none">{fmtRaceTime(plan.settings.goalSec)}</span>
                <span className="mt-1.5 block text-[1rem] leading-none text-ink-soft">your goal</span>
              </p>
            </div>
            <FinishLine race={a.race} />
            <p className="mt-2 text-[1.02rem] text-ink-soft">
              Likely {fmtRaceTime(a.raceDay.lowSec)} to {fmtRaceTime(a.raceDay.highSec)}. {a.raceStretch ? `Stretch: ${fmtRaceTime(a.raceStretch.totalSec)}, with every session done and a calm day. ` : null}
            </p>
            <button type="button" className="neo-btn mt-3 px-3.5" onClick={() => go("stats")}>
              <ChartLine aria-hidden="true" />
              See the chart
            </button>
          </Widget>
        ) : null}
      </aside>
    </div>
  );
}
