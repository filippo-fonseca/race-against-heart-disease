"use client";

import { CalendarCheck2, CalendarRange, Layers } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { fmtPlanDay } from "@/lib/plan/describe";
import { itemState } from "@/lib/plan/metrics";
import { RACE_DAY, TRAINING_DAYS, TRAINING_START, TRAINING_WEEKS, addDays, daysBetween, eachDay, weekStartFor } from "@/lib/training/dates";
import { SPORTS, type SportBucket } from "@/lib/training/types";
import { fmtHM, fmtMonth, sportLabel } from "../../training/format";
import { SportIcon, SportTag } from "./icons";
import type { PlanItem } from "@/lib/plan/types";
import { Check, Fold, Ev, Legend, Segmented, describeItem, dragProps, sizeOf, sportVar } from "./bits";
import { usePlan, useStored } from "./context";

const ZOOMS = [
  { value: "days", label: "Days" },
  { value: "weeks", label: "Weeks" },
  { value: "season", label: "Season" },
] as const;
type Zoom = (typeof ZOOMS)[number]["value"];

/** Pixels per day. The whole season squeezes into the width there is. */
const DAY_PX: Record<Exclude<Zoom, "season">, number> = { days: 132, weeks: 40 };
/** The frozen name column. */
const NAMES = 112;
const ROW: Record<Zoom, number> = { days: 46, weeks: 32, season: 44 };

const DATES = eachDay(TRAINING_START, RACE_DAY);
const pct = (days: number) => `${(days / TRAINING_DAYS) * 100}%`;
const index = (date: string) => daysBetween(TRAINING_START, date);
const MONTHS = DATES.filter((d, i) => i === 0 || d.endsWith("-01"));

function Names({ children }: { children: React.ReactNode }) {
  return <div className="tl-names sticky left-0 z-20 flex shrink-0 items-start px-3 pt-2.5" style={{ width: NAMES }}>{children}</div>;
}

/** One sport's sessions along the season, stacked when a day has two. */
function SportLane({ sport, zoom }: { sport: SportBucket; zoom: Zoom }) {
  const ctx = usePlan();
  const { a, items, dragged, move, peek, peeked } = ctx;
  const [open, setOpen] = useStored(`timeline.${sport}`, "open");
  const [over, setOver] = useState<number | null>(null);
  const stack = new Map<string, number>();
  const mine = items
    .filter((i) => i.sport === sport)
    .sort((x, y) => x.date.localeCompare(y.date) || x.position - y.position)
    .map((item) => {
      const row = stack.get(item.date) ?? 0;
      stack.set(item.date, row + 1);
      return { item, row };
    });
  const rows = zoom === "season" ? 1 : Math.max(1, ...mine.map((m) => m.row + 1));
  const longest = Math.max(1, ...mine.map((m) => m.item.minutes ?? 0));
  const shown = open === "open";

  const dayAt = (e: DragEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(TRAINING_DAYS - 1, Math.floor(((e.clientX - box.left) / box.width) * TRAINING_DAYS)));
  };
  const place = (item: PlanItem, row: number) => {
    const left = pct(index(item.date));
    if (zoom !== "season") return { left: `calc(${left} + 3px)`, width: `calc(${pct(1)} - 6px)`, top: 6 + row * ROW[zoom], height: ROW[zoom] - 6 };
    const h = 8 + 28 * ((item.minutes ?? 0) / longest);
    return { left: `calc(${left} + 1px)`, width: `calc(${pct(1)} - 2px)`, bottom: 4, height: h };
  };
  return (
    <div className="tl-row flex">
      <Names>
        <button type="button" className="flex items-center gap-2" aria-expanded={shown} aria-label={sportLabel[sport]} onClick={() => setOpen(shown ? "closed" : "open")}>
          <Fold open={shown} />
          <SportTag sport={sport} />
        </button>
      </Names>
      <div
        className="tl-lane relative flex-1"
        style={{ height: shown ? rows * ROW[zoom] + 8 : 36 }}
        onDragOver={(e) => {
          if (zoom === "season" || dragged.current?.item.sport !== sport) return;
          e.preventDefault();
          const at = dayAt(e);
          if (at !== over) setOver(at);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
        }}
        onDrop={(e) => {
          setOver(null);
          const d = dragged.current;
          if (!d || d.item.sport !== sport) return;
          e.preventDefault();
          const date = addDays(TRAINING_START, dayAt(e));
          if (date !== d.item.date) move(d.item, date);
        }}
      >
        {over !== null ? <span className="tl-over" style={{ left: pct(over), width: pct(1) }} /> : null}
        {shown
          ? mine.map(({ item, row }) => {
              const state = itemState(item, a.links, a.today);
              return (
                <Ev
                  key={item.id}
                  className={`absolute ${zoom === "days" ? "" : "ev-tile"}`}
                  style={{ ...sportVar(sport), ...place(item, row) }}
                  data-state={state}
                  data-on={peeked === item.id || undefined}
                  aria-label={`${fmtPlanDay(item.date)}: ${describeItem(item, state)}`}
                  title={`${fmtPlanDay(item.date)}: ${[item.title, ...sizeOf(item)].join(", ")}`}
                  onOpen={() => peek({ id: item.id })}
                  {...(zoom === "season" ? {} : dragProps(ctx, item, state))}
                >
                  {zoom === "days" ? (
                    <>
                      <span className="flex items-center gap-1">
                        {state === "done" ? <Check className="h-2.5 w-2.5 shrink-0 text-red" /> : null}
                        <SportIcon sport={sport} className="h-3 w-3 opacity-80" />
                        <span className={`truncate font-serif text-[0.9rem] leading-tight ${state === "skipped" ? "line-through" : ""}`}>{item.title}</span>
                      </span>
                      <span className="num block truncate text-[0.7rem] leading-tight text-ink-soft">{sizeOf(item)[0]}</span>
                    </>
                  ) : zoom === "weeks" ? (
                    <span className="num text-[0.7rem]">{item.minutes ? Math.round(item.minutes) : ""}</span>
                  ) : null}
                </Ev>
              );
            })
          : null}
      </div>
    </div>
  );
}

export function TimelineView() {
  const { plan, a, shown, date, go } = usePlan();
  const [stored, setZoom] = useStored("timeline.zoom", "days");
  const zoom = ZOOMS.find((z) => z.value === stored)?.value ?? "days";
  const scroller = useRef<HTMLDivElement>(null);
  const day = index(date);

  const centre = (at: number, smooth: boolean) => {
    const el = scroller.current;
    if (!el) return;
    const lane = el.scrollWidth - NAMES;
    el.scrollTo({ left: (at / TRAINING_DAYS) * lane - (el.clientWidth - NAMES) * 0.3, behavior: smooth ? "smooth" : "instant" });
  };
  useEffect(() => centre(day, false), [zoom, day]);

  const width = zoom === "season" ? "100%" : NAMES + TRAINING_DAYS * DAY_PX[zoom];
  return (
    <section aria-labelledby="timeline-title">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div>
          <p className="label">Nov 2 to Apr 4</p>
          <h2 id="timeline-title" className="mt-1 font-serif text-[2rem] leading-none tracking-tight sm:text-[2.6rem]">
            Timeline
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Segmented label="Zoom" options={ZOOMS} value={zoom} onPick={setZoom} />
          <button type="button" className="neo-btn px-3.5" onClick={() => centre(index(a.today), true)}>
            <CalendarCheck2 aria-hidden="true" />
            Today
          </button>
        </div>
      </div>

      <div className="neo-card mt-6 overflow-hidden">
        <div ref={scroller} className="tl-scroll relative overflow-x-auto" tabIndex={0} role="region" aria-label="Timeline, scrolls sideways">
          <div className="relative" style={{ width, minWidth: zoom === "season" ? 860 : undefined }}>
            {/* First, so every bar is painted over the lines. */}
            <div className="pointer-events-none absolute bottom-0 right-0" style={{ left: NAMES, top: zoom === "season" ? 32 : 68 }} aria-hidden="true">
              <span className="tl-today" style={{ left: pct(index(a.today) + 0.5) }} />
              <span className="tl-race" style={{ left: `calc(${pct(TRAINING_DAYS)} - 2px)` }} />
            </div>
            <div className="flex">
              <Names>{null}</Names>
              <div className="relative h-8 flex-1">
                {MONTHS.map((m, i) => (
                  <span key={m} className="absolute top-2 whitespace-nowrap" style={{ left: pct(index(m)), width: pct((i + 1 < MONTHS.length ? index(MONTHS[i + 1]) : TRAINING_DAYS) - index(m)) }}>
                    <span className="label sticky inline-block !text-ink" style={{ left: NAMES + 10 }}>
                      {fmtMonth(m)} {m.slice(0, 4)}
                    </span>
                  </span>
                ))}
              </div>
            </div>
            {zoom === "season" ? null : (
              <div className="flex">
                <Names>{null}</Names>
                <div className="relative h-9 flex-1">
                  {DATES.map((d, i) => (
                    <button
                      key={d}
                      type="button"
                      tabIndex={-1}
                      onClick={() => go("day", d)}
                      aria-label={`Open ${fmtPlanDay(d)}`}
                      className={`num absolute top-1 text-center leading-tight ${d === a.today ? "font-bold text-red" : i % 7 > 4 ? "text-ink" : "text-ink-soft"} ${zoom === "days" ? "text-[0.85rem]" : "text-[0.75rem]"}`}
                      style={{ left: pct(i), width: pct(1) }}
                    >
                      {zoom === "days" ? `${fmtPlanDay(d).slice(0, 3)} ${Number(d.slice(8))}` : Number(d.slice(8))}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="tl-row flex">
              <Names>
                <span className="label flex items-center gap-1.5 !text-ink">
                  <Layers aria-hidden="true" className="h-3.5 w-3.5 text-red" />
                  Blocks</span>
              </Names>
              <div className="tl-lane relative h-[46px] flex-1">
                {plan.blocks.map((b) => {
                  const here = a.week >= b.startWeek && a.week <= b.endWeek;
                  const past = b.endWeek < a.week;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      className="tl-block absolute top-1.5 h-[33px]"
                      data-here={here || undefined}
                      data-past={past || undefined}
                      style={{ left: `calc(${pct((b.startWeek - 1) * 7)} + 3px)`, width: `calc(${pct((b.endWeek - b.startWeek + 1) * 7)} - 6px)` }}
                      title={`${b.name}, weeks ${b.startWeek} to ${b.endWeek}${b.focus ? `: ${b.focus}` : ""}`}
                      onClick={() => go("blocks", weekStartFor(b.startWeek))}
                    >
                      <span className="tl-stick">
                        {b.name}
                        {zoom === "season" ? null : <span className="opacity-75"> · {b.focus}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="tl-row flex">
              <Names>
                <span className="label flex items-center gap-1.5 !text-ink">
                  <CalendarRange aria-hidden="true" className="h-3.5 w-3.5 text-red" />
                  Weeks</span>
              </Names>
              <div className="tl-lane relative h-[46px] flex-1">
                {Array.from({ length: TRAINING_WEEKS }, (_, i) => {
                  const w = a.weeks[i];
                  const meta = plan.weeks.find((x) => x.week === i + 1);
                  const share = w.plannedMin ? Math.min(1, w.doneMin / w.plannedMin) : 0;
                  return (
                    <button
                      key={i}
                      type="button"
                      className="tl-week absolute top-1.5 h-[33px]"
                      data-here={i + 1 === a.week || undefined}
                      style={{ left: `calc(${pct(i * 7)} + 3px)`, width: `calc(${pct(7)} - 6px)` }}
                      title={`Week ${i + 1}: ${meta?.focus ?? ""}, ${fmtHM(w.doneMin * 60)} done of ${fmtHM(w.plannedMin * 60)}`}
                      aria-label={`Open week ${i + 1}, ${meta?.focus ?? ""}`}
                      onClick={() => go("week", weekStartFor(i + 1))}
                    >
                      <span className="tl-week-fill" style={{ width: `${share * 100}%` }} />
                      <span className="tl-stick relative">
                        {zoom === "season" ? i + 1 : `Wk ${i + 1}`}
                        {zoom === "season" ? null : <span className="text-ink-soft"> · {zoom === "days" ? `${meta?.focus ?? ""} · ${fmtHM(w.plannedMin * 60)} planned` : meta?.focus}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {SPORTS.filter((s) => shown.has(s)).map((s) => (
              <SportLane key={s} sport={s} zoom={zoom} />
            ))}

          </div>
        </div>
      </div>
      <Legend>{zoom === "weeks" ? <span className="normal-case !tracking-normal">Numbers are minutes.</span> : zoom === "season" ? <span className="normal-case !tracking-normal">Taller means longer.</span> : null}</Legend>
    </section>
  );
}
