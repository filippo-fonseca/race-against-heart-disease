import Link from "next/link";
import { fmtHM, fmtShort } from "@/components/training/format";
import type { Analysis } from "@/lib/plan/metrics";
import type { PlanBlock, PlanWeek } from "@/lib/plan/types";
import { ScrollToWeek } from "./ScrollToWeek";
import { TRAINING_WEEKS, addDays, weekStartFor } from "@/lib/training/dates";

const BAR = 46;

/** The whole plan in one row: every block, its weeks, and where today is. A week opens below. */
export function BlockStrip({ blocks, weeks, a, selected, hrefFor }: { blocks: PlanBlock[]; weeks: PlanWeek[]; a: Analysis; selected: number; hrefFor: (week: number) => string }) {
  const max = Math.max(1, ...a.weeks.map((w) => Math.max(w.plannedMin, w.doneMin)));
  const h = (min: number) => Math.round((min / max) * BAR);
  return (
    <nav aria-label="Weeks and blocks" className="rail-strip relative -mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
      <ScrollToWeek week={selected} />
      <div className="grid min-w-[860px] gap-x-[3px]" style={{ gridTemplateColumns: `repeat(${TRAINING_WEEKS}, minmax(0, 1fr))` }}>
        {blocks.map((b) => {
          const here = a.week >= b.startWeek && a.week <= b.endWeek;
          const past = b.endWeek < a.week;
          return (
            <div
              key={b.id}
              className={`mb-2 min-w-0 border-t-2 pr-2 pt-1.5 ${here ? "border-red" : past ? "border-ink" : "border-rule"}`}
              style={{ gridRow: 1, gridColumn: `${b.startWeek} / ${b.endWeek + 1}` }}
            >
              <div className={`truncate font-serif text-[1.08rem] leading-tight ${here ? "text-red" : "text-ink"}`}>{b.name}</div>
              <div className="label text-balance !text-[0.66rem] !leading-tight !tracking-[0.02em]">
                {fmtShort(weekStartFor(b.startWeek))} to {fmtShort(addDays(weekStartFor(b.endWeek), 6))}
              </div>
            </div>
          );
        })}
        {a.weeks.map((w) => {
          const meta = weeks.find((x) => x.week === w.week);
          const now = w.week === a.week;
          const open = w.week === selected;
          return (
            <Link
              key={w.week}
              href={hrefFor(w.week)}
              scroll={false}
              aria-current={open ? "true" : undefined}
              aria-label={`Week ${w.week}, ${meta?.focus ?? ""}, ${fmtHM(w.plannedMin * 60)} planned`}
              title={`Week ${w.week}: ${meta?.focus ?? ""}`}
              className={`flex flex-col items-center rounded-lg px-0.5 pb-1.5 pt-2 transition-colors ${open ? "bg-ink/[0.07]" : "hover:bg-ink/[0.04]"}`}
              style={{ gridRow: 2, gridColumn: w.week }}
            >
              <span className="relative block w-3/5" style={{ height: BAR }}>
                <span className="absolute inset-x-0 bottom-0 rounded-t-[3px] bg-ink opacity-[0.16]" style={{ height: h(w.plannedMin) }} />
                <span className="absolute inset-x-[22%] bottom-0 rounded-t-[2px] bg-red" style={{ height: h(w.doneMin) }} />
              </span>
              <span className={`num mt-1.5 text-[0.85rem] leading-none ${now ? "font-bold text-red" : "text-ink"}`}>{w.week}</span>
              <span className="label mt-1 !text-[0.58rem] !leading-none !tracking-normal">{now ? "now" : meta?.recovery ? "easy" : " "}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
