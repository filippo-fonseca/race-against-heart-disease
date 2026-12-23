"use client";

import { BedDouble, CalendarDays, LayoutList, Moon, Plus, StickyNote, Target } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type DragEvent } from "react";
import { fmtPlanDay, fmtPlanMin } from "@/lib/plan/describe";
import { blockAt, itemState } from "@/lib/plan/metrics";
import { MIN_SHOWN, fmtTime, placeDay, toClock, type Slot } from "@/lib/plan/schedule";
import { RACE_DAY, TRAINING_WEEKS, addDays, weekNumber, weekStartFor } from "@/lib/training/dates";
import { fmtHM, fmtWeekRange } from "../../training/format";
import { SportIcon, SportTag } from "./icons";
import { AddItem, AddNote, EditWeek, NoteCard } from "../Editors";
import { ItemCard } from "../ItemCard";
import { ScaleWeeks } from "../ScaleWeeks";
import { dayViews, weekDates } from "../views";
import { Check, Ev, Legend, Segmented, Stepper, describeItem, dragProps, sizeOf, sportVar } from "./bits";
import { usePlan, useStored } from "./context";
import { Extra } from "./DayView";
import { WeekWidget } from "./WeekWidget";

/** Pixels per hour. */
const HOUR = 52;
const SNAP = 15;
/** Shown even when nothing is on; wider when something is earlier or later. */
const HOURS = [6, 21] as const;

const subscribeMinute = (cb: () => void) => {
  const t = setInterval(cb, 30_000);
  return () => clearInterval(t);
};

/** Minutes after midnight on the plan's clock. Null on the server. */
function useNow(timeZone: string): number | null {
  return useSyncExternalStore(
    subscribeMinute,
    () => {
      const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" }).format(new Date()).split(":").map(Number);
      return (h % 24) * 60 + m;
    },
    () => null,
  );
}

function Event({ slot, from }: { slot: Slot; from: number }) {
  const ctx = usePlan();
  const { item, act } = slot;
  const min = Math.max(MIN_SHOWN, slot.min);
  const height = (min / 60) * HOUR - 3;
  const box = { top: ((slot.start - from) / 60) * HOUR, height, left: `${(slot.lane / slot.lanes) * 100}%`, width: `calc(${100 / slot.lanes}% - 4px)` };
  const sport = item?.sport ?? act!.sport;
  const state = item ? itemState(item, ctx.a.links, ctx.a.today) : "done";
  const time = `${slot.from === "usual" ? "~" : ""}${fmtTime(slot.start)}`;
  const inside = (
    <>
      <span className="flex items-center gap-1.5">
        {state === "done" ? <Check className="h-3 w-3 shrink-0 text-red" /> : null}
        <SportIcon sport={sport} className="h-3.5 w-3.5 opacity-80" />
        <span className={`truncate font-serif text-[0.95rem] leading-tight ${state === "skipped" ? "line-through" : ""}`}>{item?.title ?? act!.name}</span>
      </span>
      {height > 38 ? (
        <span className="num mt-0.5 block truncate text-[0.74rem] leading-tight text-ink-soft">
          {time}
          {item ? `, ${act ? fmtPlanMin(act.min) : (sizeOf(item)[0] ?? "")}` : `, ${fmtPlanMin(act!.min)}`}
        </span>
      ) : null}
      {height > 62 ? <SportTag sport={sport} className="mt-1.5" /> : null}
    </>
  );
  const props = { style: { ...sportVar(sport), ...box }, "data-state": state, "data-short": height < 30 || undefined, "data-loose": slot.from === "usual" || undefined };
  if (!item) {
    const holder = ctx.items.find((i) => ctx.a.links.get(i.id)?.includes(act!.id));
    return (
      <div className="ev absolute" {...props} title={`${act!.name}, ${holder ? `linked to ${holder.title} on ${fmtPlanDay(holder.date)}` : "not linked to a session"}`}>
        {inside}
      </div>
    );
  }
  return (
    <Ev
      className="absolute"
      {...props}
      data-on={ctx.peeked === item.id || undefined}
      aria-label={`${describeItem(item, state)}, ${slot.from === "usual" ? "no time set, usually " : ""}${fmtTime(slot.start)}`}
      onOpen={() => ctx.peek({ id: item.id })}
      {...dragProps(ctx, item, state, 60 / HOUR)}
    >
      {inside}
    </Ev>
  );
}

function DayColumn({ date, slots, from, to, now }: { date: string; slots: Slot[]; from: number; to: number; now: number | null }) {
  const { a, readOnly, dragged, move, peek } = usePlan();
  const [drop, setDrop] = useState<{ start: number; min: number } | null>(null);
  const startAt = (e: DragEvent<HTMLElement>) => {
    const d = dragged.current;
    if (!d) return null;
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    const raw = from + (y / HOUR) * 60 - d.grabMin;
    const start = Math.max(0, Math.min(24 * 60 - SNAP, Math.round(raw / SNAP) * SNAP));
    return { start, min: d.item.minutes ?? MIN_SHOWN };
  };
  return (
    <div
      className="cal-col relative"
      data-today={date === a.today || undefined}
      style={{ height: ((to - from) / 60) * HOUR, "--hour": `${HOUR}px` } as React.CSSProperties}
      onDragOver={(e) => {
        const at = startAt(e);
        if (!at) return;
        e.preventDefault();
        if (at.start !== drop?.start) setDrop(at);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrop(null);
      }}
      onDrop={(e) => {
        const at = startAt(e);
        const d = dragged.current;
        setDrop(null);
        if (!at || !d) return;
        e.preventDefault();
        move(d.item, date, toClock(at.start));
      }}
      onDoubleClick={(e) => {
        if (readOnly || e.target !== e.currentTarget) return;
        const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
        peek({ date, startTime: toClock(Math.floor((from + (y / HOUR) * 60) / 30) * 30) });
      }}
    >
      {slots.map((s) => (
        <Event key={s.key} slot={s} from={from} />
      ))}
      {drop ? (
        <div className="cal-drop" style={{ top: ((drop.start - from) / 60) * HOUR, height: (Math.max(MIN_SHOWN, drop.min) / 60) * HOUR - 3 }}>
          {fmtTime(drop.start)}
        </div>
      ) : null}
      {date === a.today && now !== null && now >= from && now <= to ? <div className="cal-now" style={{ top: ((now - from) / 60) * HOUR }} /> : null}
    </div>
  );
}

function Grid({ week }: { week: number }) {
  const { plan, a, items, acts, usual, shown, go, readOnly, peek } = usePlan();
  const now = useNow(plan.settings.timeZone);
  const scroller = useRef<HTMLDivElement>(null);
  const dates = weekDates(week);
  const days = dates.map((date) => placeDay(items.filter((i) => i.date === date), acts.filter((x) => x.date === date), usual, a.links).filter((s) => shown.has(s.item?.sport ?? s.act!.sport)));
  const all = days.flat();
  const from = Math.min(HOURS[0], ...all.map((s) => Math.floor(s.start / 60))) * 60;
  const to = Math.min(24, Math.max(HOURS[1], ...all.map((s) => Math.ceil((s.start + Math.max(MIN_SHOWN, s.min)) / 60)))) * 60;
  const first = all.length ? Math.min(...all.map((s) => s.start)) : 7 * 60;

  // Open on the week's first session rather than on an empty dawn.
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = Math.max(0, ((first - from) / 60) * HOUR - 24);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when another week opens, never while he drags
  }, [week]);

  return (
    <div className="neo-card overflow-hidden">
      <div ref={scroller} className="cal-scroll relative max-h-[74vh] overflow-y-auto">
        <div className="cal-head sticky top-0 z-20 grid grid-cols-[3.6rem_repeat(7,minmax(0,1fr))]">
          <span />
          {dates.map((d) => {
            const its = items.filter((i) => i.date === d && shown.has(i.sport));
            const min = its.reduce((n, i) => n + (i.minutes ?? 0), 0);
            return (
              <div key={d} className="group relative py-3 text-center">
                <button type="button" onClick={() => go("day", d)} aria-label={`Open ${fmtPlanDay(d)}`} className="mx-auto block rounded-xl px-2">
                  <span className={`label block ${d === a.today ? "!text-red" : ""}`}>{fmtPlanDay(d).slice(0, 3)}</span>
                  <span className={`num mx-auto mt-1 grid h-8 w-8 place-items-center rounded-full text-[1.15rem] leading-none ${d === a.today ? "bg-red-fill text-white" : ""}`}>{Number(d.slice(8))}</span>
                </button>
                <span className="num mt-1 block h-4 text-[0.74rem] leading-4 text-ink-soft">{d === RACE_DAY ? "Race day" : min ? fmtHM(min * 60) : "Rest"}</span>
                {readOnly ? null : (
                  <button type="button" onClick={() => peek({ date: d })} aria-label={`Plan a session on ${fmtPlanDay(d)}`} title="Plan a session" className="neo-add absolute right-1 top-2">
                    <Plus aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <div className="grid grid-cols-[3.6rem_repeat(7,minmax(0,1fr))] pt-2">
          <div className="relative" aria-hidden="true">
            {Array.from({ length: (to - from) / 60 }, (_, i) => (
              <span key={i} className="num absolute right-2.5 -translate-y-1/2 whitespace-nowrap text-[0.7rem] text-ink-soft" style={{ top: i * HOUR }}>
                {fmtTime(from + i * 60)}
              </span>
            ))}
          </div>
          {dates.map((d, i) => (
            <DayColumn key={d} date={d} slots={days[i]} from={from} to={to} now={now} />
          ))}
        </div>
      </div>
    </div>
  );
}

function List({ week }: { week: number }) {
  const { plan, a, items, acts, shown, readOnly, go, dragged, move } = usePlan();
  const [over, setOver] = useState<string | null>(null);
  return (
    <ol className="grid gap-5 lg:grid-cols-2">
      {weekDates(week).map((date) => {
        const views = dayViews(items, a, acts, date).filter((v) => shown.has(v.item.sport));
        const min = views.reduce((n, v) => n + (v.item.minutes ?? 0), 0);
        const isToday = date === a.today;
        return (
          <li
            key={date}
            className="neo-card px-4 py-4 sm:px-5"
            data-over={over === date || undefined}
            onDragOver={(e) => {
              if (!dragged.current) return;
              e.preventDefault();
              if (over !== date) setOver(date);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
            }}
            onDrop={(e) => {
              setOver(null);
              const d = dragged.current;
              if (!d) return;
              e.preventDefault();
              if (d.item.date !== date) move(d.item, date);
            }}
          >
            <h3 className="flex items-center justify-between border-b border-rule pb-2">
              <button type="button" onClick={() => go("day", date)} className="neo-act" data-danger={isToday || undefined}>
                <CalendarDays aria-hidden="true" />
                {fmtPlanDay(date)}
                {isToday ? " · Today" : ""}
              </button>
              <span className="label">{min ? fmtHM(min * 60) : ""}</span>
            </h3>
            {views.length ? (
              <ul className="mt-1">
                {views.map((v) => (
                  <ItemCard key={`${v.item.id}-${v.item.status}`} view={v} />
                ))}
              </ul>
            ) : (
              <p className="mt-3 flex items-center gap-2 text-[1.05rem] text-ink-soft">
                <BedDouble aria-hidden="true" className="h-4 w-4" />
                Rest
              </p>
            )}
            <Extra date={date} />
            {plan.notes
              .filter((n) => n.date === date)
              .map((n) => (
                <details key={`${n.id}-${n.version}`} className="mt-3">
                  <summary className="label cursor-pointer">
                    {n.kind === "briefing" ? <Moon aria-hidden="true" className="mr-1.5 inline h-3.5 w-3.5 text-red" /> : <StickyNote aria-hidden="true" className="mr-1.5 inline h-3.5 w-3.5 text-red" />}
                    {n.kind === "briefing" ? "Evening briefing" : "Note"}
                  </summary>
                  <div className="mt-2">
                    <NoteCard note={n} readOnly={readOnly} />
                  </div>
                </details>
              ))}
            {readOnly ? null : (
              <div className="mt-3 flex flex-wrap gap-2">
                <AddItem date={date} />
                <AddNote date={date} />
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

const LAYOUTS = [
  { value: "calendar", label: "Calendar", icon: <CalendarDays /> },
  { value: "list", label: "List", icon: <LayoutList /> },
] as const;

export function WeekView() {
  const { plan, a, date, go, readOnly } = usePlan();
  const [layout, setLayout] = useStored("week", "calendar");
  const week = weekNumber(date);
  const meta = plan.weeks.find((w) => w.week === week);
  const place = blockAt(plan.blocks, week);
  const list = layout === "list";
  return (
    <section aria-labelledby="week-title">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <p className="label">
            Week {week} of {TRAINING_WEEKS}
            {place ? ` · ${place.block.name} block, week ${place.weekOf} of ${place.weeks}` : ""}
          </p>
          <h2 id="week-title" className="mt-1 font-serif text-[2rem] leading-none tracking-tight sm:text-[2.6rem]">
            {fmtWeekRange(weekStartFor(week))}
          </h2>
          <p className="mt-2.5 text-[1.08rem]">
            <Target aria-hidden="true" className="mr-2 inline h-4 w-4 -translate-y-px text-red" />
            {meta?.focus || "No focus set"}
            {meta?.recovery && !/recovery/i.test(meta.focus) ? ". Recovery week" : ""}
          </p>
          {meta?.notes ? <p className="max-w-[60ch] text-[1.02rem] text-ink-soft">{meta.notes}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="max-md:hidden">
            <Segmented label="Week layout" options={LAYOUTS} value={list ? "list" : "calendar"} onPick={setLayout} />
          </div>
          <Stepper
            what="week"
            prev={week > 1 ? () => go("week", addDays(weekStartFor(week), -7)) : null}
            next={week < TRAINING_WEEKS ? () => go("week", addDays(weekStartFor(week), 7)) : null}
            today={() => go("week", a.today)}
            atToday={week === a.week}
          />
        </div>
      </div>
      {readOnly || !meta ? null : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <EditWeek key={`${week}-${meta.version}`} week={meta} />
          {week >= a.week ? <ScaleWeeks from={week} to={week} what={`week ${week}`} /> : null}
        </div>
      )}

      <div className="mt-6">
        <WeekWidget week={week} wide />
      </div>

      {/* Seven columns don't fit a phone, so there it is always the list. */}
      <div className={`mt-6 ${list ? "hidden" : "max-md:hidden"}`}>
        <Grid week={week} />
        <Legend>
          <span className="normal-case !tracking-normal">~ means no time set, so it sits at your usual hour.</span>
        </Legend>
      </div>
      <div className={`mt-6 ${list ? "" : "md:hidden"}`}>
        <List week={week} />
      </div>
    </section>
  );
}
