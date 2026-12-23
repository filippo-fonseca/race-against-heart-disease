"use client";

import { useEffect, useRef, useState } from "react";
import { fmtPlanDay } from "@/lib/plan/describe";
import { SportPill } from "../../training/SportPill";
import { SessionBody } from "../ItemCard";
import { ItemForm } from "../ItemForm";
import { dayViews } from "../views";
import { usePlan, type Peek } from "./context";

/** A session opened beside the calendar, like a page in Notion's side peek. A sheet from below on a phone. */
export function PeekPanel({ open }: { open: Peek }) {
  const { a, items, acts, peek, go } = usePlan();
  const panel = useRef<HTMLElement>(null);
  const [editing, setEditing] = useState(false);
  const item = "id" in open ? items.find((i) => i.id === open.id) : null;
  const view = item ? dayViews(items, a, acts, item.date).find((v) => v.item.id === item.id) : undefined;
  const gone = "id" in open && !view;

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") peek(null);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (back?.isConnected) back.focus({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opened session (keyed by it)
  }, []);

  if (gone) return null;
  const date = view?.item.date ?? ("date" in open ? open.date : a.today);
  return (
    <>
      <button type="button" className="fixed inset-0 z-[55] bg-ink/25 md:hidden" aria-label="Close" tabIndex={-1} onClick={() => peek(null)} />
      <aside ref={panel} tabIndex={-1} role="dialog" aria-label={view?.item.title ?? "New session"} className="peek z-[56] outline-none">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            className="label underline decoration-rule underline-offset-4 hover:!text-red"
            onClick={() => {
              peek(null);
              go("day", date);
            }}
          >
            {fmtPlanDay(date)}
          </button>
          <button type="button" className="neo-btn w-9" aria-label="Close" onClick={() => peek(null)}>
            <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden="true">
              <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        {view ? (
          <>
            <div className="mt-4 flex items-center gap-2.5">
              <SportPill sport={view.item.sport} />
              <span className={`label ${view.state === "missed" ? "!text-red" : ""}`}>{{ done: "Done", missed: "Missed", skipped: "Skipped", today: "Today", planned: "Planned" }[view.state]}</span>
            </div>
            <h2 className="mb-5 mt-2 font-serif text-[1.8rem] leading-tight tracking-tight">{view.item.title}</h2>
            {editing ? (
              <ItemForm key={view.item.version} item={view.item} date={date} onClose={() => setEditing(false)} />
            ) : (
              <SessionBody key={view.item.version} view={view} onEdit={() => setEditing(true)} onRemoved={() => peek(null)} />
            )}
          </>
        ) : (
          <>
            <h2 className="mb-5 mt-3 font-serif text-[1.8rem] leading-tight tracking-tight">New session</h2>
            <ItemForm item={null} date={date} startTime={"startTime" in open ? open.startTime : undefined} onClose={() => peek(null)} />
          </>
        )}
      </aside>
    </>
  );
}
