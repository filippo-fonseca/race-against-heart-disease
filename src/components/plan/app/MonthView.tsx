"use client";

import { Flag, Plus } from "lucide-react";
import { useState } from "react";
import { fmtPlanDay } from "@/lib/plan/describe";
import { blockAt, itemState } from "@/lib/plan/metrics";
import { RACE_DAY, TRAINING_START, addDays, eachDay, inWindow, weekNumber, weekStartOf } from "@/lib/training/dates";
import { SPORTS } from "@/lib/training/types";
import { sportFill } from "../../training/charts/frame";
import { fmtHM } from "../../training/format";
import { Check, Ev, Legend, Stepper, describeItem, dragProps, sizeOf, sportVar } from "./bits";
import { SportIcon } from "./icons";
import { usePlan } from "./context";

const MONTH = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
/** Chips per day before "more". */
const CHIPS = 4;

const monthStart = (date: string) => `${date.slice(0, 7)}-01`;
const shift = (date: string, by: number) => {
  const d = new Date(`${monthStart(date)}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return d.toISOString().slice(0, 10);
};
const inside = (date: string) => (date < TRAINING_START ? TRAINING_START : date > RACE_DAY ? RACE_DAY : date);

export function MonthView() {
  const ctx = usePlan();
  const { plan, a, items, shown, date, go, peek, peeked, dragged, move, readOnly } = ctx;
  const [over, setOver] = useState<string | null>(null);
  const first = monthStart(date);
  const last = addDays(shift(date, 1), -1);
  const days = eachDay(weekStartOf(first), addDays(weekStartOf(last), 6));
  return (
    <section aria-labelledby="month-title">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <h2 id="month-title" className="font-serif text-[2rem] leading-none tracking-tight sm:text-[2.6rem]">
          {MONTH.format(new Date(`${first}T00:00:00Z`))}
        </h2>
        <Stepper
          what="month"
          prev={first > TRAINING_START ? () => go("month", inside(shift(date, -1))) : null}
          next={last < RACE_DAY ? () => go("month", inside(shift(date, 1))) : null}
          today={() => go("month", a.today)}
          atToday={date.slice(0, 7) === a.today.slice(0, 7)}
        />
      </div>

      <div className="mt-6 grid grid-cols-7 gap-1 sm:gap-2.5">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <span key={d} className="label pb-1 text-center max-sm:!text-[0.66rem]">
            {d}
          </span>
        ))}
        {days.map((d, i) => {
          if (!inWindow(d)) return <span key={d} className="month-off" />;
          const its = items.filter((x) => x.date === d && shown.has(x.sport)).sort((x, y) => x.position - y.position);
          const min = its.reduce((n, x) => n + (x.minutes ?? 0), 0);
          const did = a.done.get(d);
          const doneMin = did ? SPORTS.filter((s) => shown.has(s)).reduce((n, s) => n + did[s].min, 0) : 0;
          const place = i % 7 === 0 ? blockAt(plan.blocks, weekNumber(d)) : null;
          const more = its.length - CHIPS;
          return (
            <div
              key={d}
              className="month-day group"
              data-today={d === a.today || undefined}
              data-race={d === RACE_DAY || undefined}
              data-out={d < first || d > last || undefined}
              data-over={over === d || undefined}
              onDragOver={(e) => {
                if (!dragged.current) return;
                e.preventDefault();
                if (over !== d) setOver(d);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
              }}
              onDrop={(e) => {
                setOver(null);
                const g = dragged.current;
                if (!g) return;
                e.preventDefault();
                if (g.item.date !== d) move(g.item, d);
              }}
            >
              {/* The whole square opens the day; the chips sit above it. */}
              <button type="button" className="absolute inset-0 rounded-[inherit]" aria-label={`Open ${fmtPlanDay(d)}, ${its.length} planned`} onClick={() => go("day", d)} />
              <span className="pointer-events-none flex items-baseline gap-2">
                <span className={`num text-[1.05rem] leading-none ${d === a.today ? "grid h-6 w-6 -translate-x-0.5 place-items-center rounded-full bg-red-fill text-[0.9rem] text-white" : ""}`}>{Number(d.slice(8))}</span>
                {place ? <span className="label truncate !text-[0.64rem] !tracking-normal max-lg:hidden">Wk {weekNumber(d)} {place.block.name}</span> : null}
                <span className="num ml-auto text-[0.72rem] text-ink-soft max-sm:hidden">{d === RACE_DAY ? <Flag aria-label="Race" className="h-3.5 w-3.5 text-red" /> : d < a.today ? (doneMin ? fmtHM(doneMin * 60) : "") : min ? fmtHM(min * 60) : ""}</span>
              </span>
              <span className="pointer-events-none mt-2 flex flex-wrap gap-1 sm:hidden">
                {its.map((x) => (
                  <span key={x.id} className="h-2 w-2 rounded-full" style={{ background: sportFill[x.sport], opacity: itemState(x, a.links, a.today) === "missed" ? 0.3 : 1 }} />
                ))}
              </span>
              <span className="relative mt-2 hidden flex-col gap-1 sm:flex">
                {its.slice(0, more === 1 ? its.length : CHIPS).map((x) => {
                  const state = itemState(x, a.links, a.today);
                  return (
                    <Ev
                      key={x.id}
                      style={sportVar(x.sport)}
                      data-state={state}
                      data-on={peeked === x.id || undefined}
                      aria-label={describeItem(x, state)}
                      title={[x.title, ...sizeOf(x)].join(", ")}
                      onOpen={() => peek({ id: x.id })}
                      {...dragProps(ctx, x, state)}
                    >
                      <span className="flex items-center gap-1">
                        {state === "done" ? <Check className="h-2.5 w-2.5 shrink-0 text-red" /> : null}
                        <SportIcon sport={x.sport} className="h-3 w-3 opacity-80" />
                        <span className={`truncate font-serif text-[0.88rem] leading-tight ${state === "skipped" ? "line-through" : ""}`}>{x.title}</span>
                      </span>
                    </Ev>
                  );
                })}
                {more > 1 ? <span className="label pointer-events-none pl-1 !text-[0.66rem]">{more} more</span> : null}
              </span>
              {readOnly ? null : (
                <button type="button" className="neo-add absolute bottom-1.5 right-1.5 max-sm:hidden" aria-label={`Plan a session on ${fmtPlanDay(d)}`} title="Plan a session" onClick={() => peek({ date: d })}>
                  <Plus aria-hidden="true" />
                </button>
              )}
            </div>
          );
        })}
      </div>
      <div className="max-sm:hidden">
        <Legend />
      </div>
      <p className="label mt-4 sm:hidden">Tap a day to open it</p>
    </section>
  );
}
