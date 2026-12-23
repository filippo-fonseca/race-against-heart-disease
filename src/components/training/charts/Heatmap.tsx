import { CalendarDays } from "lucide-react";
import { totalsBySport } from "@/lib/training/aggregate";
import { dayNumber } from "@/lib/training/dates";
import type { Activity } from "@/lib/training/types";
import { ChartFrame } from "./frame";
import { fmtDay, fmtHM, fmtMonth } from "../format";
import { sportRows, tipProps, type Tip } from "../tips";

const CELL = 11;
const GAP = 3;
const PITCH = CELL + GAP;
const LEFT = 16;
const TOP = 13;
const DOW = ["M", "", "W", "", "F", "", "S"];

/**
 * Calendar heatmap: one column per week of the window (Nov 2 to race day), Monday on top.
 * Red intensity scales with minutes trained that day. Trained days link to
 * their cards in the feed (see DayJump).
 */
export function Heatmap({
  start,
  totalWeeks,
  today,
  raceDay,
  minutes,
  links,
  activities,
  addDays,
}: {
  start: string;
  totalWeeks: number;
  today: string;
  raceDay: string;
  /** minutes trained per YYYY-MM-DD */
  minutes: Map<string, number>;
  /** feed link per trained YYYY-MM-DD */
  links: Map<string, string>;
  activities: Activity[];
  addDays: (iso: string, n: number) => string;
}) {
  const width = LEFT + totalWeeks * PITCH;
  const height = TOP + 7 * PITCH + 4;

  const cells: { x: number; y: number; date: string; week: number; min: number }[] = [];
  const months: { x: number; text: string }[] = [];
  let lastMonth = "";

  for (let w = 0; w < totalWeeks; w++) {
    for (let d = 0; d < 7; d++) {
      const date = addDays(start, w * 7 + d);
      cells.push({ x: LEFT + w * PITCH, y: TOP + d * PITCH, date, week: w + 1, min: minutes.get(date) ?? 0 });
      if (d === 0) {
        const m = fmtMonth(date);
        if (m !== lastMonth) {
          months.push({ x: LEFT + w * PITCH, text: m });
          lastMonth = m;
        }
      }
    }
  }

  const dayTip = (date: string, min: number): Tip => {
    const title = `Day ${dayNumber(date)} · ${fmtDay(date)}`;
    if (min > 0) {
      const t = totalsBySport(activities.filter((a) => a.date === date));
      return {
        title,
        value: fmtHM(min * 60),
        rows: sportRows({ swim: t.swim.timeSec, bike: t.bike.timeSec, run: t.run.timeSec, strength: t.strength.timeSec }),
      };
    }
    if (date === raceDay) return { title, note: "Race day." };
    return { title, note: date > today ? "Still to come." : date === today ? "Nothing logged yet." : "Rest day." };
  };

  const trained = cells.filter((c) => c.min > 0).length;
  const pastDays = cells.filter((c) => c.date <= today).length;

  return (
    <ChartFrame
      icon={<CalendarDays aria-hidden="true" className="ico" />}
      title="Calendar"
      meta={`${trained} / ${pastDays} days`}
      label="Calendar heatmap of training days"
      summary={`Training days since day one: ${trained} of ${pastDays} days so far had at least one session. Darker red means more minutes. Select a day to jump to its sessions.`}
    >
      <svg viewBox={`0 0 ${width} ${height}`} className="block w-full" shapeRendering="crispEdges">
        {months.map((m) => (
          <text key={m.x + m.text} x={m.x} y={8} fontSize={8}>
            {m.text.toUpperCase()}
          </text>
        ))}
        {DOW.map((l, i) =>
          l ? (
            <text key={i} x={0} y={TOP + i * PITCH + CELL - 2} fontSize={8}>
              {l}
            </text>
          ) : null,
        )}
        {cells.map((c) => {
          const future = c.date > today;
          const isToday = c.date === today;
          const isRace = c.date === raceDay;
          const t = Math.min(1, c.min / 150);
          const fill = c.min > 0 ? "var(--red)" : future ? "var(--empty)" : "none";
          const opacity = c.min > 0 ? 0.18 + 0.82 * t : 1;
          const rect = (
            <rect
              className="cal-cell"
              x={c.x}
              y={c.y}
              width={CELL}
              height={CELL}
              fill={fill}
              fillOpacity={opacity}
              stroke={isRace ? "var(--red)" : isToday ? "var(--ink)" : c.min > 0 || future ? "none" : "var(--rule)"}
              strokeWidth={1}
            />
          );
          // Covers the gaps too, so the card does not blink between days.
          const hit = <rect className="tip-hit" x={c.x - GAP / 2} y={c.y - GAP / 2} width={PITCH} height={PITCH} />;
          const tip = tipProps(dayTip(c.date, c.min));
          const href = links.get(c.date);
          if (!href) {
            return (
              <g key={c.date} {...tip}>
                {rect}
                {hit}
              </g>
            );
          }
          const label = `${fmtDay(c.date)}, ${fmtHM(c.min * 60)}`;
          return (
            // A plain SVG link; DayJump (client) turns the click into an in-place scroll or navigation.
            <a key={c.date} href={href} className="cal-day" aria-label={label} {...tip}>
              {rect}
              {hit}
            </a>
          );
        })}
        {/* hairline bracket under the week being read; toggled by the scroll spy */}
        {Array.from({ length: totalWeeks }, (_, w) => (
          <line
            key={w}
            className="wk-mark"
            data-week={w + 1}
            x1={LEFT + w * PITCH}
            x2={LEFT + w * PITCH + CELL}
            y1={height - 1}
            y2={height - 1}
            stroke="var(--ink)"
            strokeWidth={1.5}
          />
        ))}
      </svg>
      <div className="label mt-2 flex justify-between !tracking-[0.06em]">
        <span>Nov 2</span>
        <span className="!text-red">Race day, Apr 4</span>
      </div>
    </ChartFrame>
  );
}
