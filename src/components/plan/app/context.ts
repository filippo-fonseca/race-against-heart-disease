"use client";

import { createContext, useContext, useSyncExternalStore, type RefObject } from "react";
import type { Analysis } from "@/lib/plan/metrics";
import type { Recorded, UsualStart } from "@/lib/plan/schedule";
import type { ScoreReport } from "@/lib/plan/score";
import type { Plan, PlanItem } from "@/lib/plan/types";
import type { SportBucket } from "@/lib/training/types";

export const VIEWS = ["day", "score", "week", "month", "timeline", "blocks", "stats"] as const;
export type View = (typeof VIEWS)[number];

/** The parts of the analysis the views read; the rest stays on the server with the charts. */
export type PlanStats = Pick<Analysis, "today" | "week" | "done" | "links" | "weeks" | "block" | "race" | "raceDay" | "raceStretch" | "soFar"> & {
  score: Pick<ScoreReport, "now" | "gap" | "weekChange">;
};

/** What the side panel shows: a session, or an empty form for a new one. */
export type Peek = { id: string } | { date: string; startTime?: string };

/** The session being dragged, and how far into it (in minutes) it was picked up. */
export interface Dragged {
  item: PlanItem;
  grabMin: number;
}

export interface PlanContext {
  plan: Plan;
  a: PlanStats;
  /** The plan's sessions with any move still being saved already applied. */
  items: PlanItem[];
  acts: Recorded[];
  usual: UsualStart;
  readOnly: boolean;
  date: string;
  /** Sports switched on in the toolbar. */
  shown: ReadonlySet<SportBucket>;
  go: (view: View, date?: string) => void;
  peek: (p: Peek | null) => void;
  peeked: string | null;
  move: (item: PlanItem, date: string, startTime?: string) => void;
  dragged: RefObject<Dragged | null>;
}

export const PlanCtx = createContext<PlanContext | null>(null);

export function usePlan(): PlanContext {
  const ctx = useContext(PlanCtx);
  if (!ctx) throw new Error("usePlan outside PlanApp");
  return ctx;
}

const STORED = "plan-stored";

/** A small choice remembered in this browser. */
export function useStored(key: string, fallback: string): [string, (v: string) => void] {
  const name = `plan.${key}`;
  const value = useSyncExternalStore(
    (cb) => {
      window.addEventListener(STORED, cb);
      window.addEventListener("storage", cb);
      return () => {
        window.removeEventListener(STORED, cb);
        window.removeEventListener("storage", cb);
      };
    },
    () => {
      try {
        return localStorage.getItem(name) ?? fallback;
      } catch {
        return fallback;
      }
    },
    () => fallback,
  );
  const set = (v: string) => {
    try {
      localStorage.setItem(name, v);
    } catch {
      // Private browsing: the choice just isn't remembered.
    }
    window.dispatchEvent(new Event(STORED));
  };
  return [value, set];
}
