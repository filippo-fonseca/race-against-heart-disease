"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { SportPill } from "./SportPill";
import type { Tip } from "./tips";

/** Half the widest tip plus a margin, so it never leaves the viewport sideways. */
const HALF_WIDTH = 138;
/** Room a tip needs above its mark; with less, it opens below. */
const ROOM_ABOVE = 200;

interface Open {
  tip: Tip;
  weekNote: string | null;
  x: number;
  y: number;
  below: boolean;
}

/**
 * The hover card for the chart rail. The charts are server-rendered, so each
 * mark carries its figures in `data-tip` (see tips.ts) and this listens for
 * the pointer reaching one: mouse hover, a tap on touch screens, or keyboard
 * focus on the calendar's day links. The mark gets `data-on` while its card is
 * open, for the highlight in training.css.
 */
export function ChartTips() {
  const [open, setOpen] = useState<Open | null>(null);

  useEffect(() => {
    let mark: Element | null = null;

    const hide = () => {
      if (!mark) return;
      mark.removeAttribute("data-on");
      mark = null;
      setOpen(null);
    };
    const show = (next: Element) => {
      if (next === mark) return;
      mark?.removeAttribute("data-on");
      mark = next;
      next.setAttribute("data-on", "true");
      const tip = JSON.parse(next.getAttribute("data-tip") ?? "{}") as Tip;
      const week = next.closest("[data-active-week]")?.getAttribute("data-active-week") ?? "";
      const box = (next.querySelector(".tip-hit") ?? next).getBoundingClientRect();
      const below = box.top < ROOM_ABOVE;
      const center = box.left + box.width / 2;
      setOpen({
        tip,
        weekNote: tip.weekNotes?.[week] ?? null,
        x: Math.max(HALF_WIDTH, Math.min(document.documentElement.clientWidth - HALF_WIDTH, center)),
        y: below ? box.bottom + 8 : box.top - 8,
        below,
      });
    };
    const reach = (target: EventTarget | null) => {
      const next = target instanceof Element ? target.closest("[data-tip]") : null;
      if (next) show(next);
      else hide();
    };

    const onOver = (e: PointerEvent) => reach(e.target);
    // Lifting a finger also "leaves" the page; a tapped card stays until the next tap or scroll.
    const onLeave = (e: PointerEvent) => {
      if (e.pointerType !== "touch") hide();
    };
    const onFocus = (e: FocusEvent) => {
      if (e.target instanceof Element && e.target.matches("[data-tip]:focus-visible")) show(e.target);
    };
    // Only the focused mark's own card: a tap elsewhere has already opened the next one.
    const onBlur = (e: FocusEvent) => {
      if (e.target === mark) hide();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
    };

    const page = document.documentElement;
    document.addEventListener("pointerover", onOver);
    page.addEventListener("pointerleave", onLeave);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onBlur);
    document.addEventListener("keydown", onKey);
    // Capture, because the rail and the small-screen strip scroll on their own.
    window.addEventListener("scroll", hide, { capture: true, passive: true });
    return () => {
      hide();
      document.removeEventListener("pointerover", onOver);
      page.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onBlur);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", hide, { capture: true });
    };
  }, []);

  if (!open) return null;
  const { tip, weekNote, x, y, below } = open;
  return createPortal(
    <div
      aria-hidden="true"
      className="pointer-events-none fixed z-50 w-max max-w-[260px] rounded-xl bg-paper/95 px-3.5 py-2.5 shadow-[0_0_0_1px_rgba(20,20,20,0.08),0_12px_28px_-12px_rgba(20,20,20,0.35)] backdrop-blur"
      style={{ left: x, top: y, transform: `translate(-50%, ${below ? "0" : "-100%"})` }}
    >
      <div className="label !text-[0.68rem]">{tip.title}</div>
      {tip.value ? <div className="num mt-1 text-[1.15rem] leading-none text-ink">{tip.value}</div> : null}
      {tip.rows?.length ? (
        <ul className="mt-2 space-y-1">
          {tip.rows.map((r) => (
            <li key={r.sport} className="flex items-center justify-between gap-4">
              <SportPill sport={r.sport} />
              <span className="num text-[0.8rem] text-ink">{r.value}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {tip.note ? <div className="mt-1.5 font-serif text-[0.88rem] leading-snug text-ink-soft">{tip.note}</div> : null}
      {weekNote ? <div className="mt-1 font-serif text-[0.88rem] leading-snug text-red">{weekNote}</div> : null}
    </div>,
    document.body,
  );
}
