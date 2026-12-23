import type { ReactNode } from "react";

/** Splits "2h 20m" or "~1:45/100 m" so the figures stand large and their units small. Plain words stay as they are. */
export function Measure({ children }: { children: string }) {
  if (!/^[~\d]/.test(children)) return children;
  return children.split(/([~\d][\d.,:]*)/).map((part, i) =>
    i % 2 || part === "" ? (
      part
    ) : (
      <span key={i} className="measure-unit whitespace-pre-wrap">
        {part}
      </span>
    ),
  );
}

export interface Stat {
  label: string;
  icon: ReactNode;
  value: string;
}

/** A session's figures in one strip: an icon, the figure with its unit, and what it is. */
export function StatStrip({ stats, className = "" }: { stats: Stat[]; className?: string }) {
  if (stats.length === 0) return null;
  return (
    <dl className={`stat-strip ${className}`}>
      {stats.map((s) => (
        <div key={s.label}>
          {s.icon}
          <span className="flex min-w-0 flex-col-reverse">
            <dt className="label mt-1 !text-[0.66rem] leading-none">{s.label}</dt>
            <dd className="num text-[1.3rem] leading-none text-ink">
              <Measure>{s.value}</Measure>
            </dd>
          </span>
        </div>
      ))}
    </dl>
  );
}
