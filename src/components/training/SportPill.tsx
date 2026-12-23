import type { ReactNode } from "react";
import { bucketOf, type Sport, type SportBucket } from "@/lib/training/types";
import { sportFill } from "./charts/frame";

/** Uppercase pill label per bucket. LIFT is `strength` internally. */
export const pillLabel: Record<SportBucket, string> = {
  swim: "SWIM",
  bike: "BIKE",
  run: "RUN",
  strength: "LIFT",
};

/** Text on each fill, picked for contrast against the sportFill swatch. */
export const onSport: Record<SportBucket, string> = {
  swim: "#141414",
  bike: "#ffffff",
  run: "var(--paper)",
  strength: "#141414",
};

/**
 * Compact rounded pill naming the sport: SWIM, BIKE, RUN or LIFT. Colors match
 * the chart palette (sportFill), so a pill in the log reads like its bar in the
 * rail.
 */
export function SportPill({
  sport,
  className = "",
  icon,
}: {
  sport: Sport;
  className?: string;
  icon?: ReactNode;
}) {
  const b = bucketOf(sport);
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full ${icon ? "h-[1.35rem] gap-1" : "h-[1.15rem]"} px-[0.45rem] font-mono text-[0.62rem] font-bold leading-none tracking-[0.1em] ${className}`}
      style={{ background: b === "bike" ? "var(--red-fill)" : sportFill[b], color: onSport[b] }}
    >
      {icon}
      {pillLabel[b]}
    </span>
  );
}
