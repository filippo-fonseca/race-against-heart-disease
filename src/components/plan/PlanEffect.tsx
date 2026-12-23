"use client";

import { useEffect, useState } from "react";
import { fmtPlanMin, fmtRaceTime } from "@/lib/plan/describe";

const SHOWN_MS = 9000;

/** What the last edit did to the hours and the projected finish. Compares each fresh render with the one before. */
export function PlanEffect({ weeks, finishSec }: { weeks: number[]; finishSec: number | null }) {
  const [prev, setPrev] = useState({ weeks, finishSec });
  const [effect, setEffect] = useState<{ n: number; lines: string[] }>({ n: 0, lines: [] });

  const moved = weeks.flatMap((min, i) => (Math.round(min) === Math.round(prev.weeks[i]) ? [] : [i]));
  const finishMoved = finishSec !== null && prev.finishSec !== null && Math.abs(finishSec - prev.finishSec) >= 1;
  if (moved.length > 0 || finishMoved) {
    setPrev({ weeks, finishSec });
    const sum = (w: number[]) => w.reduce((n, m) => n + m, 0);
    const lines =
      moved.length > 2
        ? [`${moved.length} weeks: ${fmtPlanMin(sum(moved.map((i) => prev.weeks[i])))} to ${fmtPlanMin(sum(moved.map((i) => weeks[i])))}`]
        : moved.map((i) => `Week ${i + 1}: ${fmtPlanMin(prev.weeks[i])} to ${fmtPlanMin(weeks[i])}`);
    if (finishSec !== null && prev.finishSec !== null) {
      const [was, now] = [fmtRaceTime(prev.finishSec), fmtRaceTime(finishSec)];
      const sec = Math.round(Math.abs(finishSec - prev.finishSec));
      lines.push(was !== now ? `Projected finish: ${was} to ${now}` : sec > 0 ? `Projected finish: ${now}, ${sec} sec ${finishSec < prev.finishSec ? "faster" : "slower"}` : `Projected finish: still ${now}`);
    }
    setEffect({ n: effect.n + 1, lines });
  }

  useEffect(() => {
    if (effect.lines.length === 0) return;
    const t = setTimeout(() => setEffect((e) => ({ n: e.n, lines: [] })), SHOWN_MS);
    return () => clearTimeout(t);
  }, [effect]);

  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex justify-center px-4">
      {effect.lines.length ? (
        <div key={effect.n} className="panel rise bg-paper px-5 py-3 text-center">
          {effect.lines.map((l) => (
            <p key={l} className="num text-[0.9rem] leading-relaxed text-ink">
              {l}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
