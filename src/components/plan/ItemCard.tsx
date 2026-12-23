"use client";

import { Activity, ArrowDown, ArrowUp, CalendarCheck2, Check as CheckIcon, Clock, Gauge, Pencil, RefreshCw, Route, SkipForward, Timer, Trash2, Zap } from "lucide-react";
import { useState } from "react";
import { moveItem, remove, reorder, setItemStatus } from "@/app/plan/actions";
import { fmtDistance, fmtPlanMin } from "@/lib/plan/describe";
import { fmtTime, type Recorded } from "@/lib/plan/schedule";
import type { ItemState } from "@/lib/plan/metrics";
import type { PlanItem } from "@/lib/plan/types";
import { SportTag } from "./app/icons";
import { Check, Fold, dragProps, sizeOf, sportVar } from "./app/bits";
import { usePlan } from "./app/context";
import { ItemForm } from "./ItemForm";
import { StravaLinks } from "./StravaLinks";
import { ErrorLine, TextButton, useSave } from "./ui";

export interface ItemView {
  item: PlanItem;
  state: ItemState;
  /** The Strava activities behind it. */
  linked: Recorded[];
  today: string;
  first: boolean;
  last: boolean;
}

export const setTime = (item: PlanItem) => (item.startTime ? fmtTime(Number(item.startTime.slice(0, 2)) * 60 + Number(item.startTime.slice(3))) : null);

function Stats({ item }: { item: PlanItem }) {
  const distance = item.distanceM ? { label: "Distance", icon: <Route />, value: `${item.sport === "bike" ? "~" : ""}${fmtDistance(item.sport, item.distanceM)}` } : null;
  const time = item.minutes ? { label: "Time", icon: <Timer />, value: fmtPlanMin(item.minutes) } : null;
  const start = setTime(item);
  const stats = [
    start ? { label: "Start", icon: <Clock />, value: start } : null,
    ...(item.sport === "bike" ? [time, distance] : [distance, time]),
    item.target ? { label: item.sport === "bike" ? "Power" : "Pace", icon: item.sport === "bike" ? <Zap /> : <Gauge />, value: item.target } : null,
    item.rpe ? { label: "RPE", icon: <Activity />, value: item.rpe } : null,
  ].filter((s) => s !== null);
  if (stats.length === 0) return null;
  return (
    <dl className="flex flex-wrap gap-2.5">
      {stats.map((s) => (
        <div key={s.label} className="neo-well flex min-w-[5.4rem] flex-col-reverse px-3.5 py-2.5">
          <dt className="label mt-1.5 flex items-center gap-1 !text-[0.66rem]">
            <span className="neo-icon">{s.icon}</span>
            {s.label}</dt>
          <dd className="num whitespace-nowrap text-[1.05rem] leading-none text-ink">{s.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** What he did in all, when the linked activities don't already say it: several of them, or his own numbers. */
function didInAll({ item, linked, state }: ItemView): string | null {
  const own = item.actualDistanceM != null || item.actualMinutes != null;
  if (state !== "done" || (linked.length < 2 && !own)) return null;
  const m = item.actualDistanceM ?? linked.reduce((n, x) => n + x.m, 0);
  const min = item.actualMinutes ?? linked.reduce((n, x) => n + x.min, 0);
  return [m > 0 && item.sport !== "strength" ? fmtDistance(item.sport, m) : null, min > 0 ? fmtPlanMin(min) : null].filter(Boolean).join(" in ") || null;
}

/** Everything about one session, with its actions. Used by the open card and the side panel. */
export function SessionBody({ view, onEdit, onRemoved }: { view: ItemView; onEdit: () => void; onRemoved?: () => void }) {
  const { readOnly } = usePlan();
  const { item, state } = view;
  const did = didInAll(view);
  const { error, pending, run } = useSave();
  const settled = state === "done" || state === "skipped";
  return (
    <div>
      <Stats item={item} />
      {did ? (
        <p className="mt-3 flex items-center gap-2 font-serif text-[1.05rem]">
          <Check className="h-3.5 w-3.5 text-red" />
          Did {did} in all
        </p>
      ) : null}
      {item.details ? (
        <ul className="mt-3.5 space-y-1.5 text-[1.05rem] leading-snug text-ink">
          {item.details.split("\n").map((line, i) => (
            <li key={i} className="flex gap-2.5">
              <span aria-hidden="true" className="mt-[0.55em] h-1 w-1 shrink-0 rounded-full bg-red" />
              <span className="min-w-0">{line}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <StravaLinks item={item} linked={view.linked} />
      {readOnly ? null : (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <TextButton icon={<Pencil />} onClick={onEdit}>Edit</TextButton>
          {state === "missed" ? (
            <TextButton icon={<CalendarCheck2 />} disabled={pending} onClick={() => run(() => moveItem(item.id, item.version, view.today))}>
              Move to today
            </TextButton>
          ) : null}
          {(state === "missed" || state === "today") ? (
            <TextButton icon={<CheckIcon />} disabled={pending} onClick={() => run(() => setItemStatus(item.id, item.version, "done"))}>
              Mark done
            </TextButton>
          ) : null}
          {!settled ? (
            <TextButton icon={<SkipForward />} disabled={pending} onClick={() => run(() => setItemStatus(item.id, item.version, "skipped"))}>
              Skip
            </TextButton>
          ) : null}
          {item.status ? (
            <TextButton icon={<RefreshCw />} disabled={pending} onClick={() => run(() => setItemStatus(item.id, item.version, null))}>
              Go by Strava again
            </TextButton>
          ) : null}
          {view.first ? null : (
            <TextButton icon={<ArrowUp />} disabled={pending} label={`Do ${item.title} earlier in the day`} onClick={() => run(() => reorder(item.id, -1))}>
              Earlier
            </TextButton>
          )}
          {view.last ? null : (
            <TextButton icon={<ArrowDown />} disabled={pending} label={`Do ${item.title} later in the day`} onClick={() => run(() => reorder(item.id, 1))}>
              Later
            </TextButton>
          )}
          <TextButton
            danger
            icon={<Trash2 />}
            disabled={pending}
            onClick={() =>
              run(async () => {
                const res = await remove("item", item.id);
                if (!res.error) onRemoved?.();
                return res;
              })
            }
          >
            Remove
          </TextButton>
        </div>
      )}
      <ErrorLine error={error} />
    </div>
  );
}

const STATE: Record<ItemState, string | null> = { done: null, missed: "Missed", skipped: "Skipped", today: null, planned: null };

/** Ticks a session off. Strava ticks most of them by itself, and those can't be unticked here. */
function Tick({ view }: { view: ItemView }) {
  const { readOnly } = usePlan();
  const { item, state } = view;
  const { error, pending, run } = useSave();
  const done = state === "done";
  const byHand = item.status === "done";
  const locked = readOnly || state === "planned" || state === "skipped" || (done && !byHand);
  const label = done ? (byHand ? `${item.title} is done. Untick it` : `${item.title}: done, from Strava`) : `Mark ${item.title} done`;
  return (
    <button
      type="button"
      className="neo-tick"
      data-done={done}
      aria-label={label}
      title={error ?? (done && !byHand ? "Done, from Strava" : undefined)}
      aria-pressed={done}
      disabled={locked || pending}
      onClick={() => run(() => setItemStatus(item.id, item.version, done ? null : "done"))}
    >
      <Check className="h-4 w-4" />
    </button>
  );
}

/** One session as a toggle: a raised card on its day, or a slim row inside a list. */
export function ItemCard({ view, big = false, startOpen = false }: { view: ItemView; big?: boolean; startOpen?: boolean }) {
  const ctx = usePlan();
  const { item, state } = view;
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(startOpen);
  const said = STATE[state];
  const time = setTime(item);

  return (
    <li className={big ? "neo-card session px-4 py-3.5 sm:px-5 sm:py-4" : "border-b border-rule py-0.5 last:border-0"} style={big ? sportVar(item.sport) : undefined} {...(open || big ? {} : dragProps(ctx, item, state))}>
      <div className="flex items-center gap-3">
        {big ? <Tick view={view} /> : null}
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`flex min-w-0 flex-1 items-center gap-3 text-left ${big ? "py-1" : "min-h-11 py-1.5"}`}>
          {big ? null : <Fold open={open} />}
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1">
            <SportTag sport={item.sport} />
            <span className={`min-w-0 font-serif leading-snug text-ink ${big ? "text-[1.25rem] sm:text-[1.35rem]" : "text-[1.08rem]"} ${state === "skipped" ? "line-through decoration-1" : ""}`}>{item.title}</span>
            {!big && state === "done" ? <Check className="h-3.5 w-3.5 text-red" /> : null}
            {said ? <span className={`label ${state === "missed" ? "!text-red" : ""}`}>{said}</span> : null}
            <span className={`num text-[0.85rem] text-ink-soft ${big ? "basis-full" : "sm:ml-auto"}`}>{[time, ...sizeOf(item)].filter(Boolean).join(" · ")}</span>
          </span>
          {big ? <Fold open={open} /> : null}
        </button>
      </div>
      {open ? (
        <div className={big ? "mt-4" : "pb-4 pl-6 pt-1"}>
          {editing ? <ItemForm key={item.version} item={item} date={item.date} onClose={() => setEditing(false)} /> : <SessionBody view={view} onEdit={() => setEditing(true)} />}
        </div>
      ) : null}
    </li>
  );
}
