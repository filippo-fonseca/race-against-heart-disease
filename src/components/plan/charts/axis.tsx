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

/**
 * The same line, rounded. Monotone cubic, so it passes through every point and
 * never rises or dips past one: a bend always comes from the data.
 */
export function curvePath(pts: [number, number][]): string {
  if (pts.length < 3) return linePath(pts);
  const slope = pts.slice(1).map(([x, y], i) => (y - pts[i][1]) / (x - pts[i][0]));
  const m = pts.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === pts.length - 1) return slope[i - 1];
    const [a, b] = [slope[i - 1], slope[i]];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  const p = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  return pts
    .map(([x, y], i) => {
      if (i === 0) return `M${p(x, y)}`;
      const [px, py] = pts[i - 1];
      const third = (x - px) / 3;
      return `C${p(px + third, py + m[i - 1] * third)} ${p(x - third, y - m[i] * third)} ${p(x, y)}`;
    })
    .join(" ");
}

export { weekNumber };
