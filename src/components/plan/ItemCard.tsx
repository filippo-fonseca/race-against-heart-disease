"use client";

import { useState } from "react";
import { moveItem, remove, reorder, setItemStatus } from "@/app/plan/actions";
import { fmtDistance, fmtPlanMin } from "@/lib/plan/describe";
import type { ItemState } from "@/lib/plan/metrics";
import type { PlanItem } from "@/lib/plan/types";
import { SportPill } from "../training/SportPill";
import { DRAG_TYPE } from "./DayDrop";
import { ItemForm } from "./ItemForm";
import { ErrorLine, TextButton, useSave } from "./ui";

export interface ItemView {
  item: PlanItem;
  state: ItemState;
  /** What was done in this sport that day; only on the day's first session of the sport. */
  done: { min: number; m: number } | null;
  today: string;
  first: boolean;
  last: boolean;
}

const STATE: Record<ItemState, { label: string; className: string } | null> = {
  done: { label: "✓ Done", className: "!text-ink" },
  missed: { label: "Missed", className: "!text-red" },
  skipped: { label: "Skipped", className: "" },
  today: null,
  planned: null,
};

function Size({ item }: { item: PlanItem }) {
  const parts = [item.distanceM ? `${item.sport === "bike" ? "~" : ""}${fmtDistance(item.sport, item.distanceM)}` : null, item.minutes ? fmtPlanMin(item.minutes) : null];
  // Rides are planned by time, everything else by distance.
  if (item.sport === "bike") parts.reverse();
  return <span className="num whitespace-nowrap text-[0.85rem] text-ink-soft">{parts.filter(Boolean).join(" · ")}</span>;
}

function Stats({ item }: { item: PlanItem }) {
  const distance = item.distanceM ? { label: "Distance", value: `${item.sport === "bike" ? "~" : ""}${fmtDistance(item.sport, item.distanceM)}` } : null;
  const time = item.minutes ? { label: "Time", value: fmtPlanMin(item.minutes) } : null;
  const stats = [
    ...(item.sport === "bike" ? [time, distance] : [distance, time]),
    item.target ? { label: item.sport === "bike" ? "Power" : "Pace", value: item.target } : null,
    item.rpe ? { label: "RPE", value: item.rpe } : null,
  ].filter((s) => s !== null);
  return (
    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-9">
      {stats.map((s) => (
        <div key={s.label} className="flex min-w-0 flex-col-reverse">
          <dt className="label mt-1">{s.label}</dt>
          <dd className="num whitespace-nowrap text-[1.1rem] leading-none text-ink sm:text-[1.3rem]">{s.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One session. `big` is today's card; otherwise a row that opens. */
export function ItemCard({ view, big = false, readOnly = false }: { view: ItemView; big?: boolean; readOnly?: boolean }) {
  const { item, state, done } = view;
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(big);
  const { error, pending, run } = useSave();
  const badge = STATE[state];
  const settled = state === "done" || state === "skipped";

  if (editing) {
    return (
      <li className="activity-card rounded-2xl bg-paper px-4 py-4 sm:px-6 sm:py-5">
        <ItemForm item={item} date={item.date} onClose={() => setEditing(false)} />
      </li>
    );
  }

  // Closed rows only, so the text of an open one can still be selected.
  const draggable = !big && !readOnly && !open && !settled;

  const title = (
    <>
      <SportPill sport={item.sport} className={big ? "mt-[0.3rem]" : ""} />
      <span className={`min-w-0 flex-1 font-serif leading-snug text-ink ${big ? "text-[1.3rem] sm:text-[1.4rem]" : "text-[1.08rem]"} ${state === "skipped" ? "line-through decoration-1" : ""}`}>
        {item.title}
      </span>
    </>
  );

  return (
    <li
      className={big ? "activity-card rounded-2xl bg-paper px-4 py-4 sm:px-6 sm:py-5" : `border-b border-rule last:border-0 ${draggable ? "lg:cursor-grab" : ""}`}
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ id: item.id, version: item.version, date: item.date }));
        e.dataTransfer.effectAllowed = "move";
      }}
    >
      {big ? (
        <div className="flex items-start gap-2.5">
          {title}
          {badge ? <span className={`label mt-[0.35rem] whitespace-nowrap ${badge.className}`}>{badge.label}</span> : null}
        </div>
      ) : (
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full flex-wrap items-center gap-x-2.5 gap-y-0.5 py-2.5 text-left">
          {title}
          <Size item={item} />
          {badge ? <span className={`label whitespace-nowrap sm:w-[4.6rem] sm:text-right ${badge.className}`}>{badge.label}</span> : <span className="hidden sm:block sm:w-[4.6rem]" />}
        </button>
      )}

      {open ? (
        <div className={big ? "" : "pb-4"}>
          <Stats item={item} />
          {done ? (
            <p className="label mt-3 !text-ink">
              Did {[done.m > 0 ? fmtDistance(item.sport, done.m) : null, done.min > 0 ? fmtPlanMin(done.min) : null].filter(Boolean).join(" in ") || "it"}
            </p>
          ) : null}
          {item.details ? (
            <ul className="mt-3 space-y-0.5 text-[1.02rem] leading-snug text-ink-soft">
              {item.details.split("\n").map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          ) : null}
          {readOnly ? null : (
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1">
              <TextButton onClick={() => setEditing(true)}>Edit</TextButton>
              {state !== "planned" && !settled ? (
                <TextButton disabled={pending} onClick={() => run(() => setItemStatus(item.id, item.version, "done"))}>
                  Mark done
                </TextButton>
              ) : null}
              {state === "missed" ? (
                <TextButton disabled={pending} onClick={() => run(() => moveItem(item.id, item.version, view.today))}>
                  Move to today
                </TextButton>
              ) : null}
              {!settled ? (
                <TextButton disabled={pending} onClick={() => run(() => setItemStatus(item.id, item.version, "skipped"))}>
                  Skip
                </TextButton>
              ) : null}
              {item.status ? (
                <TextButton disabled={pending} onClick={() => run(() => setItemStatus(item.id, item.version, null))}>
                  Go by Strava again
                </TextButton>
              ) : null}
              {view.first ? null : (
                <TextButton disabled={pending} label={`Do ${item.title} earlier in the day`} onClick={() => run(() => reorder(item.id, -1))}>
                  Earlier
                </TextButton>
              )}
              {view.last ? null : (
                <TextButton disabled={pending} label={`Do ${item.title} later in the day`} onClick={() => run(() => reorder(item.id, 1))}>
                  Later
                </TextButton>
              )}
              <TextButton danger disabled={pending} onClick={() => run(() => remove("item", item.id))}>
                Remove
              </TextButton>
            </div>
          )}
          <ErrorLine error={error} />
        </div>
      ) : null}
    </li>
  );
}
