"use client";

import { useState, type ReactNode } from "react";
import { moveItem } from "@/app/plan/actions";
import { ErrorLine, useSave } from "./ui";

export const DRAG_TYPE = "application/x-plan-session";

/** One day of the week. Drop a session on it to move the session there; the edit form does the same by date. */
export function DayDrop({ date, id, className = "", children }: { date: string; id: string; className?: string; children: ReactNode }) {
  const [over, setOver] = useState(false);
  const { error, pending, run } = useSave();
  return (
    <li
      id={id}
      className={`${className} -mx-3 rounded-xl px-3 transition-colors ${over ? "bg-red/[0.06]" : ""} ${pending ? "opacity-60" : ""}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        setOver(false);
        const raw = e.dataTransfer.getData(DRAG_TYPE);
        if (!raw) return;
        e.preventDefault();
        const from = JSON.parse(raw) as { id: string; version: number; date: string };
        if (from.date !== date) run(() => moveItem(from.id, from.version, date));
      }}
    >
      {children}
      <ErrorLine error={error} />
    </li>
  );
}
