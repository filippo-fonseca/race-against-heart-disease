import type { Analysis } from "@/lib/plan/metrics";
import { curvePath } from "./axis";

const W = 300;
const H = 64;
const PAD = 8;

/** The projected finish as a bare line, faster lower: solid to today, dashed to race day. The full chart is under Charts. */
export function FinishLine({ race }: { race: Analysis["race"] }) {
  const pts = race.flatMap((r) => (r.estimate ? [{ week: r.week, sec: r.estimate.totalSec, projected: r.projected }] : []));
  if (pts.length < 2) return null;
  const secs = pts.map((p) => p.sec);
  const lo = Math.min(...secs);
  const hi = Math.max(...secs);
  const first = pts[0].week;
  const last = pts[pts.length - 1].week;
  const xy = pts.map((p): [number, number] => [PAD + ((p.week - first) / (last - first)) * (W - 2 * PAD), PAD + ((hi - p.sec) / (hi - lo || 1)) * (H - 2 * PAD)]);
  const now = Math.max(0, pts.findLastIndex((p) => !p.projected));
  const [cx, cy] = xy[now];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 block w-full" aria-hidden="true">
      <g fill="none" stroke="var(--red)" strokeWidth={2.25} strokeLinecap="round">
        <path d={curvePath(xy.slice(now))} strokeDasharray="1 5" strokeOpacity={0.8} />
        <path className="glow-line" d={curvePath(xy.slice(0, now + 1))} />
      </g>
      <circle cx={cx} cy={cy} r={7.5} fill="var(--red)" fillOpacity={0.22} />
      <circle cx={cx} cy={cy} r={3.5} fill="var(--red)" />
    </svg>
  );
}
