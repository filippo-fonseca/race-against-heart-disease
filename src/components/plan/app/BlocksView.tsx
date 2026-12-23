"use client";

import { CalendarDays, CalendarRange, ChevronsDownUp, ChevronsUpDown, Flame, Plus, Target } from "lucide-react";
import { useState } from "react";
import { fmtPlanDay } from "@/lib/plan/describe";
import type { PlanBlock } from "@/lib/plan/types";
import { addDays, eachDay, weekNumber, weekStartFor } from "@/lib/training/dates";
import { fmtHM, fmtShort, fmtWeekRange } from "../../training/format";
import { EditBlock, EditWeek } from "../Editors";
import { ItemCard } from "../ItemCard";
import { ScaleWeeks } from "../ScaleWeeks";
import { dayViews, weekDates } from "../views";
import { Fold } from "./bits";
import { usePlan } from "./context";

function Bar({ done, planned }: { done: number; planned: number }) {
  return (
    <span className="neo-well block h-2.5 w-full !rounded-full p-[2px]">
      {done > 0 && planned > 0 ? <span className="season-fill block h-full min-w-1.5 rounded-full" style={{ width: `${Math.min(100, (done / planned) * 100)}%` }} /> : null}
    </span>
  );
}

function WeekToggle({ week, open, toggle }: { week: number; open: boolean; toggle: () => void }) {
  const { plan, a, items, acts, shown, readOnly, go, peek } = usePlan();
  const meta = plan.weeks.find((w) => w.week === week);
  const w = a.weeks[week - 1];
  const now = week === a.week;
  return (
    <li className="border-t border-rule">
      <button type="button" aria-expanded={open} onClick={toggle} className="grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 py-3 text-left sm:grid-cols-[auto_minmax(0,1fr)_8rem_9.5rem]">
        <Fold open={open} />
        <span className="min-w-0">
          <span className={`font-serif text-[1.15rem] leading-snug ${now ? "text-red" : ""}`}>
            Week {week}
            {meta?.focus ? `: ${meta.focus}` : ""}
          </span>
          <span className="label block">
            {fmtWeekRange(weekStartFor(week))}
            {now ? " · This week" : ""}
            {meta?.recovery ? " · Recovery" : ""}
          </span>
        </span>
        <span className="max-sm:col-start-2">
          <Bar done={w.doneMin} planned={w.plannedMin} />
        </span>
        <span className="num text-[0.85rem] text-ink-soft max-sm:col-start-2 sm:text-right">{week > a.week ? `${fmtHM(w.plannedMin * 60)} planned` : `${fmtHM(w.doneMin * 60)} of ${fmtHM(w.plannedMin * 60)}`}</span>
      </button>
      {open ? (
        <div className="pb-5 sm:pl-6">
          {meta?.notes ? <p className="mb-2 text-[1.02rem] text-ink-soft">{meta.notes}</p> : null}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="neo-btn px-3.5" onClick={() => go("week", weekStartFor(week))}>
              <CalendarRange aria-hidden="true" />
              Open in calendar
            </button>
            {readOnly || !meta ? null : (
              <>
                <EditWeek key={meta.version} week={meta} />
                {week >= a.week ? <ScaleWeeks from={week} to={week} what={`week ${week}`} /> : null}
              </>
            )}
          </div>
          {weekDates(week).map((date) => {
            const views = dayViews(items, a, acts, date).filter((v) => shown.has(v.item.sport));
            return (
              <div key={date} className="mt-4">
                <h4 className="flex items-center justify-between">
                  <button type="button" onClick={() => go("day", date)} className="neo-act" data-danger={date === a.today || undefined}>
                    <CalendarDays aria-hidden="true" />
                    {fmtPlanDay(date)}
                  </button>
                  {readOnly ? null : (
                    <button type="button" onClick={() => peek({ date })} aria-label={`Plan a session on ${fmtPlanDay(date)}`} className="neo-act">
                      <Plus aria-hidden="true" />
                      Add
                    </button>
                  )}
                </h4>
                {views.length ? (
                  <ul>
                    {views.map((v) => (
                      <ItemCard key={`${v.item.id}-${v.item.status}`} view={v} />
                    ))}
                  </ul>
                ) : (
                  <p className="text-[1.02rem] text-ink-soft">Rest</p>
                )}
              </div>
            );
          })}
        </div>
      ) : null}
    </li>
  );
}

const weeksOf = (b: PlanBlock) => Array.from({ length: b.endWeek - b.startWeek + 1 }, (_, i) => b.startWeek + i);

/** The whole plan as toggles: block, week, session. */
export function BlocksView() {
  const { plan, a, date, readOnly } = usePlan();
  const start = weekNumber(date);
  const startBlock = plan.blocks.find((b) => start >= b.startWeek && start <= b.endWeek);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set([startBlock?.id ?? "", `w${start}`]));
  const toggle = (key: string) =>
    setOpen((was) => {
      const now = new Set(was);
      if (!now.delete(key)) now.add(key);
      return now;
    });
  const allOpen = plan.blocks.every((b) => open.has(b.id));
  return (
    <section aria-labelledby="blocks-title">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 id="blocks-title" className="font-serif text-[2rem] leading-none tracking-tight sm:text-[2.6rem]">
          Blocks
        </h2>
        <button type="button" className="neo-btn px-3.5" onClick={() => setOpen(allOpen ? new Set() : new Set([...open, ...plan.blocks.map((b) => b.id)]))}>
          {allOpen ? <ChevronsDownUp aria-hidden="true" /> : <ChevronsUpDown aria-hidden="true" />}
          {allOpen ? "Close all" : "Open all blocks"}
        </button>
      </div>
      <ol className="mt-6 space-y-5">
        {plan.blocks.map((b) => {
          const here = a.week >= b.startWeek && a.week <= b.endWeek;
          const weeks = weeksOf(b);
          const sum = weeks.reduce((n, w) => ({ p: n.p + a.weeks[w - 1].plannedMin, d: n.d + a.weeks[w - 1].doneMin }), { p: 0, d: 0 });
          const isOpen = open.has(b.id);
          const days = eachDay(weekStartFor(b.startWeek), addDays(weekStartFor(b.endWeek), 6));
          return (
            <li key={b.id} className="neo-card px-4 py-4 sm:px-6 sm:py-5">
              <h3>
                <button type="button" aria-expanded={isOpen} onClick={() => toggle(b.id)} className="grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 text-left sm:grid-cols-[auto_minmax(0,1fr)_8rem_9.5rem]">
                  <Fold open={isOpen} />
                  <span className="min-w-0">
                    <span className={`font-serif text-[1.5rem] leading-tight ${here ? "text-red" : ""}`}>{b.name}</span>
                    <span className="label block">
                      Weeks {b.startWeek} to {b.endWeek} · {fmtShort(days[0])} to {fmtShort(days[days.length - 1])}
                      {here ? ` · You're in week ${a.week - b.startWeek + 1} of ${weeks.length}` : ""}
                    </span>
                  </span>
                  <span className="max-sm:col-start-2">
                    <Bar done={sum.d} planned={sum.p} />
                  </span>
                  <span className="num text-[0.85rem] text-ink-soft max-sm:col-start-2 sm:text-right">{b.startWeek > a.week ? `${fmtHM(sum.p * 60)} planned` : `${fmtHM(sum.d * 60)} of ${fmtHM(sum.p * 60)}`}</span>
                </button>
              </h3>
              {isOpen ? (
                <div className="mt-3 sm:pl-6">
                  {b.focus ? <p className="flex items-start gap-2 text-[1.1rem] leading-snug">
                      <Target aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-red" />
                      {b.focus}
                    </p> : null}
                  {b.keySessions ? <p className="mt-1.5 flex items-start gap-2 text-[1.02rem] leading-snug text-ink-soft">
                      <Flame aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-red" />
                      {b.keySessions}
                    </p> : null}
                  {readOnly ? null : (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <EditBlock key={b.version} block={b} />
                      {b.endWeek >= a.week ? <ScaleWeeks from={b.startWeek} to={b.endWeek} what={`the ${b.name} block`} /> : null}
                    </div>
                  )}
                  <ol className="mt-3">
                    {weeks.map((w) => (
                      <WeekToggle key={w} week={w} open={open.has(`w${w}`)} toggle={() => toggle(`w${w}`)} />
                    ))}
                  </ol>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
