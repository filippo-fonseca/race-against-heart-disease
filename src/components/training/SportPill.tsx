import { Bike, Dumbbell, Footprints, Waves, type LucideIcon } from "lucide-react";
import type { CSSProperties } from "react";
import { bucketOf, type Sport, type SportBucket } from "@/lib/training/types";
import { sportFill } from "./charts/frame";

export const SPORT_ICON: Record<SportBucket, LucideIcon> = { swim: Waves, bike: Bike, run: Footprints, strength: Dumbbell };

export function SportIcon({ sport, className = "h-4 w-4", style }: { sport: SportBucket; className?: string; style?: CSSProperties }) {
  const Icon = SPORT_ICON[sport];
  return <Icon aria-hidden="true" className={`shrink-0 ${className}`} style={style} />;
}

/** Uppercase pill label per bucket. LIFT is `strength` internally. */
export const pillLabel: Record<SportBucket, string> = {
  swim: "SWIM",
  bike: "BIKE",
  run: "RUN",
  strength: "LIFT",
};

/** What a sport's name sits on: its chart colour, but a red dark enough for white text in dark mode. */
export const pillFill: Record<SportBucket, string> = { ...sportFill, bike: "var(--red-fill)" };

/** Text on each fill, picked for contrast against the sportFill swatch. */
export const pillText: Record<SportBucket, string> = {
  swim: "#141414",
  bike: "#ffffff",
  run: "var(--paper)",
  strength: "#141414",
};

/**
 * Compact rounded pill with the sport's icon and name: SWIM, BIKE, RUN or LIFT. Colors match
 * the chart palette (sportFill), so a pill in the log reads like its bar in the
 * rail.
 */
export function SportPill({ sport, className = "" }: { sport: Sport; className?: string }) {
  const b = bucketOf(sport);
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full h-[1.35rem] gap-1 px-[0.45rem] font-mono text-[0.62rem] font-bold leading-none tracking-[0.1em] ${className}`}
      style={{ background: pillFill[b], color: pillText[b] }}
    >
      <SportIcon sport={b} className="h-3 w-3" />
      {pillLabel[b]}
    </span>
  );
}
