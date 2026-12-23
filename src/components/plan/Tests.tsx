import { Bike, Footprints, Waves } from "lucide-react";
import type { ReactNode } from "react";
import { fmtPlanDay, fmtRaceTime } from "@/lib/plan/describe";
import { benchmarkAt } from "@/lib/plan/metrics";
import type { Benchmark, BenchmarkKind } from "@/lib/plan/types";
import { AddBenchmark, RemoveBenchmark } from "./Editors";

const TEST: Record<BenchmarkKind, { label: string; icon: ReactNode; show: (v: number) => string }> = {
  ftp_w: { label: "Bike FTP", icon: <Bike />, show: (v) => `${Math.round(v)} W` },
  run_5k_sec: { label: "Run 5K", icon: <Footprints />, show: (v) => fmtRaceTime(v) },
  swim_100_sec: { label: "Swim per 100 m", icon: <Waves />, show: (v) => fmtRaceTime(v) },
};

/** Every test result, the ones no longer in force struck through. */
export function Tests({ benchmarks, today, readOnly }: { benchmarks: Benchmark[]; today: string; readOnly: boolean }) {
  const inForce = new Set((Object.keys(TEST) as BenchmarkKind[]).map((k) => benchmarkAt(benchmarks, k, today)?.id));
  const line = (b: Benchmark) => (
    <li key={b.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1.5 border-b border-rule py-2 last:border-0">
      <span className={`flex w-40 shrink-0 items-center gap-2 ${inForce.has(b.id) ? "" : "text-ink-soft"}`}>
        <span className="neo-icon">{TEST[b.kind].icon}</span>
        {TEST[b.kind].label}
      </span>
      <span className={`num ${inForce.has(b.id) ? "text-ink" : "text-ink-soft line-through"}`}>{TEST[b.kind].show(b.value)}</span>
      <span className="min-w-0 flex-1 text-[0.98rem] text-ink-soft">
        {fmtPlanDay(b.date)}
        {b.note ? `, ${b.note}` : ""}
      </span>
      {readOnly ? null : <RemoveBenchmark benchmark={b} />}
    </li>
  );
  return (
    <>
      <ul className="text-[1.05rem]">{[...benchmarks].sort((x, y) => x.kind.localeCompare(y.kind) || y.date.localeCompare(x.date)).map(line)}</ul>
      {readOnly ? null : <AddBenchmark today={today} />}
    </>
  );
}
