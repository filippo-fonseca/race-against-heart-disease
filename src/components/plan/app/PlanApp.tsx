"use client";

import { CalendarDays, CalendarRange, ChartGantt, ChartLine, CircleAlert, Eye, EyeOff, HeartPulse, Layers, Sun, type LucideIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { startTransition, useEffect, useMemo, useOptimistic, useRef, useState, type ReactNode } from "react";
import { moveItem } from "@/app/plan/actions";
import type { Recorded, UsualStart } from "@/lib/plan/schedule";
import type { Plan, PlanItem } from "@/lib/plan/types";
import { inWindow, isISODate, weekStartFor, TRAINING_WEEKS } from "@/lib/training/dates";
import { SPORTS, type SportBucket } from "@/lib/training/types";
import { sportLabel } from "../../training/format";
import { sportVar } from "./bits";
import { BlocksView } from "./BlocksView";
import { PlanCtx, VIEWS, type Dragged, type Peek, type PlanStats, type View } from "./context";
import { SportIcon } from "./icons";
import { DayView } from "./DayView";
import { MonthView } from "./MonthView";
import { PeekPanel } from "./PeekPanel";
import { SeasonBar } from "./SeasonBar";
import { ScoreView } from "./ScoreView";
import { StatsView, type StatSlots } from "./StatsView";
import { TimelineView } from "./TimelineView";
import { WeekView } from "./WeekView";

const TABS: Record<View, string> = { day: "Today", score: "Filippo Score", week: "Week", month: "Month", timeline: "Timeline", blocks: "Blocks", stats: "Charts" };
const TAB_ICON: Record<View, LucideIcon> = { day: Sun, score: HeartPulse, week: CalendarRange, month: CalendarDays, timeline: ChartGantt, blocks: Layers, stats: ChartLine };
/** Views where hiding a sport makes sense. */
const FILTERED: readonly View[] = ["week", "month", "timeline", "blocks"];

type Move = { id: string; date: string; startTime?: string };
const withMove = (items: PlanItem[], m: Move) => items.map((i) => (i.id === m.id ? { ...i, date: m.date, startTime: m.startTime ?? i.startTime, position: m.date === i.date ? i.position : 99 } : i));

/** The view and the day live in the address, so a view can be linked to and the back button works. */
function usePlace(today: string): { view: View; date: string } {
  const params = useSearchParams();
  const week = Number(params.get("week"));
  const asked = params.get("date");
  const oldWeek = Number.isInteger(week) && week >= 1 && week <= TRAINING_WEEKS;
  const view = VIEWS.find((v) => v === params.get("view")) ?? (oldWeek ? "week" : "day");
  const date = isISODate(asked) && inWindow(asked) ? asked : oldWeek ? weekStartFor(week) : inWindow(today) ? today : weekStartFor(1);
  return { view, date };
}

export function PlanApp({ plan, a, acts, usual, readOnly, slots }: { plan: Plan; a: PlanStats; acts: Recorded[]; usual: UsualStart; readOnly: boolean; slots: StatSlots & { score: ReactNode } }) {
  const { view, date } = usePlace(a.today);
  const [items, applyMove] = useOptimistic(plan.items, withMove);
  const [shown, setShown] = useState<ReadonlySet<SportBucket>>(() => new Set(SPORTS));
  const [open, setOpen] = useState<Peek | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dragged = useRef<Dragged | null>(null);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 9000);
    return () => clearTimeout(t);
  }, [error]);

  const ctx = useMemo(() => {
    const go = (to: View, day?: string) => {
      const params = new URLSearchParams(window.location.search);
      params.delete("week");
      params.set("view", to);
      const next = day ?? date;
      if (next === a.today) params.delete("date");
      else params.set("date", next);
      window.history.pushState(null, "", `?${params}`);
      setOpen(null);
    };
    const move = (item: PlanItem, to: string, startTime?: string) => {
      // The dragged element is gone once it moves, so its dragend may never fire.
      dragged.current = null;
      if (to === item.date && (startTime === undefined || startTime === item.startTime)) return;
      startTransition(async () => {
        applyMove({ id: item.id, date: to, startTime });
        const res = await moveItem(item.id, item.version, to, startTime).catch(() => ({ error: "It didn't save. Check your connection and try again." }));
        setError(res.error);
      });
    };
    return { plan, a, items, acts, usual, readOnly, date, shown, go, peek: setOpen, peeked: open && "id" in open ? open.id : null, move, dragged };
  }, [plan, a, items, acts, usual, readOnly, date, shown, open, applyMove]);

  const toggle = (s: SportBucket) =>
    setShown((was) => {
      const now = new Set(was);
      if (!now.delete(s)) now.add(s);
      return now;
    });

  return (
    <PlanCtx value={ctx}>
      {/* The score page opens with the score itself. */}
      {view === "score" ? null : (
        <div className="mt-6">
          <SeasonBar blocks={plan.blocks} today={a.today} week={a.week} score={a.score} onPick={() => ctx.go("blocks", a.today)} onScore={() => ctx.go("score", a.today)} />
        </div>
      )}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
        <nav aria-label="Plan views" className="neo-seg neo-seg-big max-sm:w-full">
          {VIEWS.map((v) => {
            const Icon = TAB_ICON[v];
            return (
              <button key={v} type="button" data-view={v} aria-current={v === view ? "page" : undefined} onClick={() => ctx.go(v, v === "day" ? a.today : undefined)}>
                <Icon aria-hidden="true" />
                {TABS[v]}
              </button>
            );
          })}
        </nav>
        {FILTERED.includes(view) ? (
          <div role="group" aria-label="Sports shown" className="flex flex-wrap gap-2.5">
            {SPORTS.map((s) => (
              <button key={s} type="button" className="neo-chip" style={sportVar(s)} aria-pressed={shown.has(s)} onClick={() => toggle(s)}>
                <SportIcon sport={s} />
                {sportLabel[s]}
                {shown.has(s) ? <Eye aria-hidden="true" className="h-3.5 w-3.5 max-sm:hidden" /> : <EyeOff aria-hidden="true" className="h-3.5 w-3.5 max-sm:hidden" />}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <div className="mt-8">
        {view === "day" ? <DayView key={date} /> : null}
        {view === "score" ? <ScoreView>{slots.score}</ScoreView> : null}
        {view === "week" ? <WeekView /> : null}
        {view === "month" ? <MonthView /> : null}
        {view === "timeline" ? <TimelineView /> : null}
        {view === "blocks" ? <BlocksView key={date} /> : null}
        {view === "stats" ? <StatsView {...slots} /> : null}
      </div>
      {open ? <PeekPanel key={JSON.stringify(open)} open={open} /> : null}
      {error ? (
        <div role="alert" className="neo-card fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 flex items-center gap-2.5 px-5 py-3 text-[1.02rem] text-red">
          <CircleAlert aria-hidden="true" className="h-5 w-5 shrink-0" />
          {error}
        </div>
      ) : null}
    </PlanCtx>
  );
}
