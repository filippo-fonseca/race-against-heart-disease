import { TRAINING_WEEKS, weekNumber } from "@/lib/training/dates";
import { fmtShort } from "../../training/format";

/** Shared geometry of the plan's rail charts, matching the public log's. */
export const W = 324;
export const LEFT = 18;
export const RIGHT = 2;
export const TOP = 6;
export const BOTTOM = 14;

/** Three to six round ticks from 0 to at least `max`. */
export function ticksTo(max: number, steps: number[]): number[] {
  const step = steps.find((s) => max / s <= 5) ?? steps[steps.length - 1];
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

export function GridLine({ y, label, x0 = LEFT }: { y: number; label: string; x0?: number }) {
  return (
    <>
      <line x1={x0} x2={W - RIGHT} y1={y} y2={y} stroke="var(--rule)" strokeWidth={1} shapeRendering="crispEdges" />
      <text x={0} y={y + 3} fontSize={8}>
        {label}
      </text>
    </>
  );
}

export function WeekLabels({ x, y }: { x: (week: number) => number; y: number }) {
  return Array.from({ length: TRAINING_WEEKS }, (_, i) => i + 1)
    .filter((w) => w % 4 === 1)
    .map((w) => (
      <text key={w} x={x(w)} y={y} fontSize={8} textAnchor="middle">
        {w}
      </text>
    ));
}

/** What solid and faded mean, under every chart that mixes the two. */
export function DoneKey({ projected = "planned", done = "done" }: { projected?: string; done?: string }) {
  return (
    <span className="label inline-flex items-center gap-3 !tracking-[0.04em]">
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block h-[7px] w-[7px] bg-ink" /> {done}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block h-[7px] w-[7px] bg-ink opacity-25" /> {projected}
      </span>
    </span>
  );
}

export const weekTitle = (week: number, weekStart: string) => `Week ${week} · from ${fmtShort(weekStart)}`;

/** "M x y L x y ..." */
export const linePath = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");

export { weekNumber };
