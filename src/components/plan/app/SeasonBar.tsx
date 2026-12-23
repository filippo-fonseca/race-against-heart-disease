import { seasonProgress } from "@/lib/plan/schedule";
import { gapWords } from "@/lib/plan/score";
import type { PlanBlock } from "@/lib/plan/types";
import { TRAINING_WEEKS, daysToRace } from "@/lib/training/dates";
import type { PlanStats } from "./context";

/** How far through the whole build he is, by days, the Filippo Score, and every block on the way to race day. */
export function SeasonBar({ blocks, today, week, score, onPick, onScore }: { blocks: PlanBlock[]; today: string; week: number; score: PlanStats["score"]; onPick: () => void; onScore: () => void }) {
  const { day, days, percent } = seasonProgress(today);
  const togo = Math.max(0, daysToRace(today));
  const at = (day / days) * TRAINING_WEEKS;
  return (
    <section aria-label="Training progress" className="neo-card px-5 py-5 sm:px-7">
      <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-3 sm:gap-6">
        <div>
          <p className="num text-[2.4rem] leading-none text-red sm:text-[3rem]">
            {percent}
            <span className="ml-0.5 text-[1.4rem]">%</span>
          </p>
          <p className="mt-1.5 font-serif text-[0.98rem] leading-tight sm:text-[1.08rem]">
            of the way through Ironman training
          </p>
        </div>
        <button type="button" className="neo-score" onClick={onScore} aria-label={`Filippo Score ${score.now.toFixed(1)}, ${gapWords(score.gap)}. Open its page`}>
          <span className="label !text-ink">Filippo Score</span>
          <span className="num mt-1.5 block text-[1.9rem] leading-none sm:text-[2.6rem]">{score.now.toFixed(1)}</span>
          <span className="mt-1.5 block font-serif text-[0.92rem] leading-tight text-ink-soft sm:text-[1.02rem]">{gapWords(score.gap)}</span>
        </button>
        <div className="text-right">
          <p className="num text-[1.7rem] leading-none sm:text-[2.2rem]">{togo}</p>
          <p className="mt-1.5 font-serif text-[0.98rem] leading-tight sm:text-[1.08rem]">{togo === 1 ? "day" : "days"} to go</p>
        </div>
      </div>
      <button type="button" onClick={onPick} className="relative mt-5 block w-full text-left" aria-label="Open the blocks">
        <span className="grid gap-1" style={{ gridTemplateColumns: blocks.map((b) => `${b.endWeek - b.startWeek + 1}fr`).join(" ") }}>
          {blocks.map((b) => {
            const here = week >= b.startWeek && week <= b.endWeek;
            const fill = Math.max(0, Math.min(1, (at - (b.startWeek - 1)) / (b.endWeek - b.startWeek + 1)));
            return (
              <span key={b.id} className="min-w-0">
                <span className="neo-well block h-3.5 overflow-hidden !rounded-full p-[3px]">
                  {fill > 0 ? <span className="season-fill block h-full rounded-full" style={{ width: `${fill * 100}%` }} /> : null}
                </span>
                <span className={`mt-2 block truncate font-serif text-[1rem] leading-tight max-sm:text-[0.82rem] ${here ? "text-red" : "text-ink-soft"} ${here ? "" : "max-sm:invisible"}`}>{b.name}</span>
              </span>
            );
          })}
        </span>
      </button>
      <p className="label mt-2">
        Day {day} of {days} · Week {week} of {TRAINING_WEEKS}
      </p>
    </section>
  );
}
