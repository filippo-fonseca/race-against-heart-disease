import type { ReactNode } from "react";
import { SPORTS, type Sport, type SportBucket } from "@/lib/training/types";

/**
 * Sport encoding within the palette. Red is reserved for the bike (the longest
 * leg). LIFT is a warm ochre so it reads as a line, a bar and a pill. The values
 * are in globals.css, one set for light and one for dark.
 */
export const sportFill: Record<Sport, string> = {
  swim: "var(--swim)",
  bike: "var(--red)",
  run: "var(--ink)",
  strength: "var(--lift)",
  other: "var(--lift)",
};

/** Sports that get their own layer in the charts, in stack order (bottom first). */
export const chartSports: readonly SportBucket[] = SPORTS;

export function ChartFrame({
  title,
  meta,
  label,
  summary,
  children,
  className = "",
}: {
  title: string;
  /** Right-aligned mono annotation, e.g. a total. */
  meta?: ReactNode;
  /** aria-label for the figure. */
  label: string;
  /** Screen-reader summary of what the chart shows. */
  summary: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <figure className={`chart panel px-4 pb-4 pt-3 ${className}`} aria-label={label}>
      <figcaption className="flex items-baseline justify-between gap-3 border-b border-rule pb-2">
        <span className="label !text-ink">{title}</span>
        {meta ? <span className="label whitespace-nowrap">{meta}</span> : null}
      </figcaption>
      <p className="sr-only">{summary}</p>
      <div className="mt-3" aria-hidden="true">
        {children}
      </div>
    </figure>
  );
}
