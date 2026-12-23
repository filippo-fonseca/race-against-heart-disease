import type { ScoreReport } from "@/lib/plan/score";
import { gapWords, signed } from "@/lib/plan/score";
import type { PlanBlock } from "@/lib/plan/types";
import { fmtDay, fmtMonth } from "../../training/format";
import { tipProps } from "../../training/tips";
import { linePath, ticksTo } from "../charts/axis";

const LEFT = 26;
const TOP = 26;
const BOTTOM = 20;
/** Smallest gap between two labels at the end of the lines. */
const LABEL_GAP = 13;

type Pt = [number, number];
/** Room for the labels at the end of the lines; both charts keep it so their days line up. */
const rightOf = (small: boolean) => (small ? 34 : 118);

/** The plan done exactly, what he did, and where it goes from here. Drawn once per width, so text keeps its size. */
export function ScoreChart({ r, blocks, width, height, className }: { r: ScoreReport; blocks: PlanBlock[]; width: number; height: number; className: string }) {
  const s = r.series;
  const last = s.length - 1;
  const small = width < 600;
  const right = rightOf(small);
  const y1 = height - BOTTOM;
  const ticks = ticksTo(Math.max(20, ...s.flatMap((p) => [p.plan, p.done ?? 0, p.every ?? 0])), [10, 20, 25, 50]);
  const max = ticks[ticks.length - 1];
  const x = (i: number) => LEFT + (i / last) * (width - right - LEFT);
  const y = (v: number) => y1 - (v / max) * (y1 - TOP);
  const pts = (get: (p: (typeof s)[number]) => number | null): Pt[] => s.flatMap((p, i) => (get(p) === null ? [] : [[x(i), y(get(p)!)] as Pt]));
  const plan = pts((p) => p.plan);
  const done = pts((p) => p.done);
  const likely = pts((p) => p.likely);
  const every = pts((p) => p.every);
  const now = done.length - 1;
  const area = (a: Pt[], b: Pt[]) => `${linePath([...a, ...b.toReversed()])} Z`;

  // Labels at the end of each line, pushed apart where the lines finish close together.
  const ends = [
    { text: "Every session", v: r.raceDay.every, color: "var(--red)" },
    { text: "Likely", v: r.raceDay.likely, color: "var(--red)" },
    { text: "Plan", v: r.raceDay.plan, color: "var(--ink)" },
  ]
    .sort((a, b) => b.v - a.v)
    .map((e) => ({ ...e, at: y(e.v) }));
  ends.forEach((e, i) => {
    if (i) e.at = Math.max(e.at, ends[i - 1].at + LABEL_GAP);
  });
  const mid = (ends[0].at + ends[ends.length - 1].at) / 2 - ends.reduce((n, e) => n + y(e.v), 0) / ends.length;
  const months = s.flatMap((p, i) => (p.date.endsWith("-01") || i === 0 ? [{ i, label: fmtMonth(p.date) }] : []));

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={className} aria-hidden="true">
      {blocks.map((b, i) => {
        const from = x((b.startWeek - 1) * 7);
        const to = x(Math.min(last, b.endWeek * 7));
        return (
          <g key={b.id}>
            {i % 2 ? <rect x={from} y={TOP - 18} width={to - from} height={y1 - TOP + 18} fill="var(--ink)" fillOpacity={0.028} /> : null}
            {small && to - from < 45 ? null : (
              <text x={from + 5} y={TOP - 7} fontSize={small ? 8 : 10.5}>
                {small && b.name.length * 5.4 > to - from ? `${b.name.slice(0, Math.max(1, Math.floor((to - from) / 5.4) - 2))}.` : b.name}
              </text>
            )}
          </g>
        );
      })}
      {ticks.map((t) => (
        <g key={t}>
          <line x1={LEFT} x2={width - right} y1={y(t)} y2={y(t)} stroke="var(--rule)" shapeRendering="crispEdges" />
          <text x={LEFT - 6} y={y(t) + 3.5} fontSize={small ? 8 : 10.5} textAnchor="end">
            {t}
          </text>
        </g>
      ))}
      {months.map((m) => (
        <text key={m.i} x={x(m.i)} y={height - 4} fontSize={small ? 8 : 10.5}>
          {m.label}
        </text>
      ))}

      {now > 0 ? <path d={area(done, plan.slice(0, now + 1))} fill="var(--red)" fillOpacity={0.13} /> : null}
      {likely.length ? <path d={area(every, likely)} fill="var(--red)" fillOpacity={0.08} /> : null}
      <path d={linePath(plan)} fill="none" stroke="var(--ink)" strokeWidth={1.5} strokeLinejoin="round" strokeOpacity={0.75} />
      <path d={linePath(every)} fill="none" stroke="var(--red)" strokeWidth={1} strokeOpacity={0.45} />
      <path d={linePath(likely)} fill="none" stroke="var(--red)" strokeWidth={2} strokeDasharray="4 4" strokeLinejoin="round" />
      <path className="glow-line" d={linePath(done)} fill="none" stroke="var(--red)" strokeWidth={2.5} strokeLinejoin="round" />

      {now >= 0 ? (
        <>
          <line x1={done[now][0]} x2={done[now][0]} y1={TOP} y2={y1} stroke="var(--red)" strokeOpacity={0.35} shapeRendering="crispEdges" />
          <circle cx={done[now][0]} cy={done[now][1]} r={small ? 9 : 13} fill="var(--red)" fillOpacity={0.2} />
          <circle cx={done[now][0]} cy={done[now][1]} r={small ? 4 : 5.5} fill="var(--red)" stroke="var(--fill)" strokeWidth={2} />
          <text x={done[now][0] + 9} y={Math.min(y1 - 8, done[now][1] + (small ? 20 : 26))} fontSize={small ? 10 : 13} style={{ fill: "var(--ink)", fontWeight: 700 }}>
            {r.now.toFixed(1)} now
          </text>
        </>
      ) : null}
      <line x1={LEFT} x2={width - right} y1={y1} y2={y1} stroke="var(--ink)" shapeRendering="crispEdges" />
      {ends.map((e) => (
        <g key={e.text}>
          <circle cx={x(last) + 6} cy={e.at - Math.max(0, mid)} r={2.5} fill={e.color} fillOpacity={e.text === "Every session" ? 0.45 : 1} />
          <text x={x(last) + 12} y={e.at - Math.max(0, mid) + 3.5} fontSize={small ? 8.5 : 10.5} style={{ fill: "var(--ink)" }}>
            {small ? "" : `${e.text} `}
            {Math.round(e.v)}
          </text>
        </g>
      ))}

      {s.map((p, i) => {
        const today = p.date === r.today;
        const v = p.done ?? p.likely ?? p.plan;
        return (
          <g
            key={p.date}
            {...tipProps({
              title: today ? "Today, so far" : fmtDay(p.date),
              value: p.done !== null ? p.done.toFixed(1) : `~${v.toFixed(1)}`,
              note:
                p.done !== null
                  ? `${today ? gapWords(r.gap).replace(/^./, (c) => c.toUpperCase()) : `Plan done exactly: ${p.plan.toFixed(1)}, so ${gapWords(p.done - p.plan)}`}.`
                  : `At your recent rate. ${(p.every ?? v).toFixed(1)} with every session done. The plan done exactly from day 1: ${p.plan.toFixed(1)}.`,
            })}
          >
            <rect className="tip-hit" x={x(i - 0.5)} y={TOP} width={x(1) - x(0)} height={y1 - TOP} />
            <line className="tip-guide" x1={x(i)} x2={x(i)} y1={TOP} y2={y1} stroke="var(--ink)" />
          </g>
        );
      })}
    </svg>
  );
}


/** Distance to the plan done exactly, day by day: ahead goes up, behind goes down. Shares its days with the chart above. */
export function GapChart({ r, width, height, className }: { r: ScoreReport; width: number; height: number; className: string }) {
  const s = r.series;
  const small = width < 600;
  const right = rightOf(small);
  const pitch = (width - right - LEFT) / (s.length - 1);
  // Today's plan line already holds the whole day, so today uses the gap so far.
  const gaps = s.map((p) => (p.date === r.today ? r.gap : (p.done ?? p.likely ?? p.plan) - p.plan));
  const reach = Math.max(2, Math.ceil(Math.max(...gaps.map(Math.abs))));
  const top = 8;
  const bottom = height - 8;
  const y = (v: number) => (top + bottom) / 2 - (v / reach) * ((bottom - top) / 2);
  const zero = y(0);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={className} aria-hidden="true">
      {[reach, 0, -reach].map((t) => (
        <g key={t}>
          <line x1={LEFT} x2={width - right} y1={y(t)} y2={y(t)} stroke={t ? "var(--rule)" : "var(--ink)"} shapeRendering="crispEdges" />
          <text x={LEFT - 6} y={y(t) + 3.5} fontSize={small ? 8 : 10.5} textAnchor="end">
            {signed(t, 0)}
          </text>
        </g>
      ))}
      <text x={width - right + 6} y={zero + 3.5} fontSize={small ? 8 : 10.5}>
        Plan
      </text>
      {s.map((p, i) => {
        const g = gaps[i];
        const x = LEFT + i * pitch;
        const past = p.done !== null;
        return (
          <g key={p.date} {...tipProps({ title: p.date === r.today ? "Today, so far" : fmtDay(p.date), value: signed(g), note: `${gapWords(g).replace(/^./, (c) => c.toUpperCase())}${past ? "" : ", at your recent rate"}.` })}>
            <rect x={x - pitch * 0.36} width={pitch * 0.72} y={Math.min(zero, y(g))} height={Math.max(0.5, Math.abs(y(g) - zero))} fill={g < 0 ? "var(--red)" : "var(--ink)"} fillOpacity={past ? 1 : 0.28} />
            <rect className="tip-hit tip-band" x={x - pitch / 2} y={top} width={pitch} height={bottom - top} />
          </g>
        );
      })}
    </svg>
  );
}
