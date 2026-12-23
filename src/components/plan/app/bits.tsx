"use client";

import { CalendarCheck2 } from "lucide-react";
import type { DragEvent, HTMLAttributes, MouseEvent, ReactNode } from "react";
import { fmtDistance, fmtPlanMin } from "@/lib/plan/describe";
import type { ItemState } from "@/lib/plan/metrics";
import type { PlanItem } from "@/lib/plan/types";
import { bucketOf } from "@/lib/training/types";
import { sportFill } from "../../training/charts/frame";
import { pillText } from "../../training/SportPill";
import { usePlan, useStored, type PlanContext } from "./context";

/** A sport's colour, and what reads on top of it. */
export const sportVar = (sport: PlanItem["sport"]) => ({ "--c": sportFill[sport], "--on": pillText[bucketOf(sport)] }) as React.CSSProperties;

export function Chevron({ open, className = "" }: { open: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true" className={`h-3 w-3 shrink-0 transition-transform duration-200 ${open ? "rotate-90" : ""} ${className}`}>
      <path d="M4 2l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Check({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true" className={className}>
      <path d="M2.2 6.4l2.5 2.5 5.1-5.6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The round button at the start of anything that opens. */
export function Fold({ open }: { open: boolean }) {
  return (
    <span className="neo-fold">
      <Chevron open={open} />
    </span>
  );
}

/** Previous, today, next. */
export function Stepper({ what, prev, next, today, atToday }: { what: string; prev: (() => void) | null; next: (() => void) | null; today: () => void; atToday: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <button type="button" className="neo-btn w-9" aria-label={`Previous ${what}`} disabled={!prev} onClick={prev ?? undefined}>
        <Chevron open={false} className="rotate-180" />
      </button>
      <button type="button" className="neo-btn px-3.5" onClick={today} aria-pressed={atToday}>
        <CalendarCheck2 aria-hidden="true" />
        Today
      </button>
      <button type="button" className="neo-btn w-9" aria-label={`Next ${what}`} disabled={!next} onClick={next ?? undefined}>
        <Chevron open={false} />
      </button>
    </div>
  );
}

/** A few choices in one inset track, the picked one raised. */
export function Segmented<T extends string>({ label, options, value, onPick }: { label: string; options: readonly { value: T; label: string; icon?: ReactNode }[]; value: T; onPick: (v: T) => void}) {
  return (
    <div role="group" aria-label={label} className="neo-seg">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onPick(o.value)}>
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A widget that folds to its title, and stays folded next time. */
export function Widget({ id, title, icon, aside, children, className = "" }: { id: string; title: ReactNode; icon?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  const [state, setState] = useStored(`widget.${id}`, "open");
  const open = state === "open";
  return (
    <section className={`neo-card px-5 py-4 ${className}`}>
      <h3>
        <button type="button" aria-expanded={open} onClick={() => setState(open ? "closed" : "open")} className="flex w-full items-center gap-2 text-left">
          <Fold open={open} />
          {icon ? <span className="neo-icon">{icon}</span> : null}
          <span className="label flex-1 !text-ink">{title}</span>
          {aside ? <span className="label whitespace-nowrap">{aside}</span> : null}
        </button>
      </h3>
      {open ? <div className="mt-3.5">{children}</div> : null}
    </section>
  );
}

/** Folds a server-rendered chart down to its title. */
export function FoldChart({ id, icon, children }: { id: string; icon?: ReactNode; children: ReactNode }) {
  const [state, setState] = useStored(`widget.${id}`, "open");
  const open = state === "open";
  return (
    <div className="fold" data-open={open}>
      <button type="button" aria-expanded={open} aria-label={open ? "Fold this chart" : "Open this chart"} onClick={() => setState(open ? "closed" : "open")}>
        <Fold open={open} />
        {icon ? <span className="neo-icon">{icon}</span> : null}
      </button>
      {children}
    </div>
  );
}

export const sizeOf = (item: PlanItem) => {
  const distance = item.distanceM ? `${item.sport === "bike" ? "~" : ""}${fmtDistance(item.sport, item.distanceM)}` : null;
  const time = item.minutes ? fmtPlanMin(item.minutes) : null;
  // Rides are planned by time, everything else by distance.
  return (item.sport === "bike" ? [time, distance] : [distance, time]).filter((x) => x !== null);
};

const SAID: Record<ItemState, string> = { done: "done", missed: "missed", skipped: "skipped", today: "today", planned: "planned" };
export const describeItem = (item: PlanItem, state: ItemState) => [item.title, ...sizeOf(item), SAID[state]].join(", ");

/** Only what is still to do can be dragged; done and skipped sessions stay where they were. */
export function dragProps(ctx: PlanContext, item: PlanItem, state: ItemState, minutesPerPx = 0) {
  if (ctx.readOnly || state === "done" || state === "skipped") return {};
  return {
    draggable: true,
    onDragStart: (e: DragEvent<HTMLElement>) => {
      e.dataTransfer.setData("text/plain", item.title);
      e.dataTransfer.effectAllowed = "move";
      ctx.dragged.current = { item, grabMin: (e.clientY - e.currentTarget.getBoundingClientRect().top) * minutesPerPx };
    },
    onDragEnd: () => {
      ctx.dragged.current = null;
    },
  };
}

/**
 * A session on a calendar: opens on click, Enter or Space. Not a <button>,
 * because Firefox won't start a drag from one.
 */
export function Ev({ onOpen, className = "", ...rest }: { onOpen: () => void } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      role="button"
      tabIndex={0}
      className={`ev cursor-pointer ${className}`}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        onOpen();
      }}
      {...rest}
    />
  );
}

const LEGEND: { state: ItemState; label: string }[] = [
  { state: "done", label: "Done" },
  { state: "planned", label: "Planned" },
  { state: "missed", label: "Missed" },
];

export function Legend({ children }: { children?: ReactNode }) {
  const { readOnly } = usePlan();
  return (
    <div className="label mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 !tracking-[0.04em]">
      {LEGEND.map((l) => (
        <span key={l.state} className="inline-flex items-center gap-2">
          <span className="ev !block h-3.5 w-6 !p-0" data-state={l.state} style={sportVar("bike")} />
          {l.label}
        </span>
      ))}
      {children}
      {readOnly ? null : <span className="hidden normal-case !tracking-normal lg:inline">Drag a session to move it. Click it to open it.</span>}
    </div>
  );
}

/** Server-rendered charts and lists link to days with plain links; this opens them without a page load. */
export function useDayLinks() {
  const { go } = usePlan();
  return (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    const link = (e.target as Element).closest("a[href*='view=day']");
    const date = link && new URL(link.getAttribute("href")!, location.href).searchParams.get("date");
    if (!date) return;
    e.preventDefault();
    go("day", date);
  };
}
