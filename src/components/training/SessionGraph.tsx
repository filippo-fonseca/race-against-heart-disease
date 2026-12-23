import { ChartSpline, HeartPulse, Map } from "lucide-react";
import type { CSSProperties } from "react";
import { mapFrame } from "@/lib/training/map";
import type { ActivityTrace, SportBucket, TraceGraph, TraceRoute } from "@/lib/training/types";
import { fmtHM, fmtMS } from "./format";
import { sportFill } from "./charts/frame";
import { tipProps } from "./tips";

/** Lines are thinner than bars, so SWIM's pale grey steps down a shade to stay readable. */
const lineColor: Record<SportBucket, string> = { ...sportFill, swim: "var(--swim-line)" };

const TITLE: Record<TraceGraph["kind"], string> = {
  "swim-pace": "Pace per 100 m",
  "run-pace": "Pace per km",
  hr: "Heart rate",
};

const isPace = (g: TraceGraph) => g.kind !== "hr";
const fmtValue = (g: TraceGraph, v: number) => (isPace(g) ? fmtMS(v) : String(Math.round(v)));
const unit = (g: TraceGraph) => (g.kind === "swim-pace" ? "/100m" : g.kind === "run-pace" ? "/km" : "bpm");

/** How far along the session a fraction of the axis is: "3.2 km", "400 m", "25m". */
function fmtAt(g: TraceGraph, f: number): string {
  if (g.kind === "hr") return fmtHM(g.span * f);
  const m = g.span * f;
  return g.kind === "swim-pace" ? `${Math.round(m / 50) * 50} m` : `${(m / 1000).toFixed(1)} km`;
}

/** The best figure on the graph: the fastest pace or the highest heart rate. */
export function graphPeak(g: TraceGraph): string {
  return `${isPace(g) ? "Best" : "Peak"} ${fmtValue(g, isPace(g) ? Math.min(...g.values) : Math.max(...g.values))} ${unit(g)}`;
}

/** Points in a 100 x 100 box, faster and harder at the top. */
function plot(g: TraceGraph): { x: number; y: number }[] {
  const lo = Math.min(...g.values);
  const hi = Math.max(...g.values);
  // A floor on the range, so an even session looks even instead of jagged.
  const range = Math.max(hi - lo, g.kind === "hr" ? 30 : g.kind === "swim-pace" ? 16 : 40);
  const mid = (hi + lo) / 2;
  return g.values.map((v, i) => {
    const up = (v - mid) / range + 0.5;
    return { x: (i / (g.values.length - 1)) * 100, y: 6 + 88 * (isPace(g) ? up : 1 - up) };
  });
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** The line and its soft fill, stretched to whatever box it sits in. */
function Line({ g, sport }: { g: TraceGraph; sport: SportBucket }) {
  const line = plot(g)
    .map((p, i) => `${i === 0 ? "M" : "L"}${r1(p.x)} ${r1(p.y)}`)
    .join("");
  return (
    <>
      <path d={`${line}L100 100L0 100Z`} fill={lineColor[sport]} fillOpacity={0.1} />
      <path
        d={line}
        fill="none"
        stroke={lineColor[sport]}
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </>
  );
}

/** The route alone, north up, for boxes too small for a map. */
export function RouteShape({ route, sport, className = "" }: { route: TraceRoute; sport: SportBucket; className?: string }) {
  const pad = 6;
  return (
    <svg
      viewBox={`${-pad} ${-pad} ${route.w + pad * 2} ${route.h + pad * 2}`}
      preserveAspectRatio="xMidYMid meet"
      className={`block ${className}`}
      aria-hidden="true"
    >
      <path
        d={route.path}
        fill="none"
        stroke={lineColor[sport]}
        strokeWidth={2.25}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** Width over height of the map on a card. */
const MAP_ASPECT = 4 / 3;

/** The route on a street map. The area around the start and finish is already cut from the line (see trace.ts). */
function RouteMap({ route, sport }: { route: TraceRoute; sport: SportBucket }) {
  const frame = mapFrame(route, MAP_ASPECT, 280);
  if (!frame) return <RouteShape route={route} sport={sport} className="aspect-[4/3] w-full rounded-xl bg-desk/60 p-2" />;
  return (
    <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-desk">
      <div className="map-tiles absolute inset-0" aria-hidden="true">
        {frame.tiles.map((t) => (
          // OpenStreetMap asks for its tiles to be loaded straight from its server, with a referrer, and only when seen.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={t.key}
            src={t.url}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute max-w-none"
            style={{ left: `${t.left}%`, top: `${t.top}%`, width: `${t.width}%`, height: `${t.height}%` }}
          />
        ))}
      </div>
      <svg
        viewBox={frame.viewBox}
        className="glow-line absolute inset-0 h-full w-full"
        style={{ "--halo": lineColor[sport] } as CSSProperties}
        aria-hidden="true"
      >
        {[
          { stroke: "var(--paper)", strokeWidth: 6 },
          { stroke: lineColor[sport], strokeWidth: 3 },
        ].map((s) => (
          <path key={s.stroke} d={route.path} fill="none" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" {...s} />
        ))}
      </svg>
      <a
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noopener"
        className="absolute bottom-0 right-0 rounded-tl-md bg-paper/85 px-1.5 py-0.5 text-[0.62rem] leading-tight text-ink-soft hover:text-ink"
      >
        © OpenStreetMap
      </a>
    </div>
  );
}

/** The small version for the 3D skyline's cards: route and graph side by side, no axes. Its caption is `graphPeak`. */
export function MiniTrace({ trace, sport }: { trace: ActivityTrace; sport: SportBucket }) {
  const { route, graph } = trace;
  if (!route && !graph) return null;
  return (
    <span className="mt-1.5 block">
      <span className="flex h-10 items-stretch gap-2 sm:h-12">
        {route ? <RouteShape route={route} sport={sport} className={graph ? "h-full w-10 shrink-0 sm:w-14" : "h-full w-full"} /> : null}
        {graph ? (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="block h-full min-w-0 flex-1" aria-hidden="true">
            <Line g={graph} sport={sport} />
          </svg>
        ) : null}
      </span>
    </span>
  );
}

/** Hover zones across a line; a short swim gets one per 100 m. */
const ZONES = 12;

/** The marquee graph on a session card, with its range on the left and how far along underneath. */
function MarqueeGraph({ g, sport }: { g: TraceGraph; sport: SportBucket }) {
  const Icon = g.kind === "hr" ? HeartPulse : ChartSpline;
  const pts = plot(g);
  const n = g.values.length;
  const zones = Math.min(ZONES, n);
  const lo = Math.min(...g.values);
  const hi = Math.max(...g.values);
  const [top, bottom] = isPace(g) ? [lo, hi] : [hi, lo];
  const yOf = (v: number) => pts[g.values.indexOf(v)].y;
  const flat = Math.abs(yOf(top) - yOf(bottom)) < 16;
  return (
    <figure className="min-w-0">
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="label inline-flex items-center gap-1.5 !text-ink">
          <Icon aria-hidden="true" className="ico !h-3.5 !w-3.5" />
          {TITLE[g.kind]}
        </span>
        <span className="label whitespace-nowrap">{graphPeak(g)}</span>
      </figcaption>
      <p className="sr-only">
        {TITLE[g.kind]} from {fmtValue(g, g.values[0])} at the start to {fmtValue(g, g.values[n - 1])} at the end, between{" "}
        {fmtValue(g, lo)} and {fmtValue(g, hi)} {unit(g)}.
      </p>
      <div className="mt-2 flex gap-2" aria-hidden="true">
        <div className="relative w-8 shrink-0">
          {(flat ? [top] : [top, bottom]).map((v) => (
            <span
              key={v}
              className="num absolute right-0 -translate-y-1/2 text-[0.68rem] leading-none text-ink-soft"
              style={{ top: `${yOf(v)}%` }}
            >
              {fmtValue(g, v)}
            </span>
          ))}
        </div>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="block h-24 min-w-0 flex-1 border-b border-ink sm:h-28">
          <Line g={g} sport={sport} />
          {Array.from({ length: zones }, (_, z) => {
            const from = Math.floor((z * n) / zones);
            const to = Math.max(from + 1, Math.floor(((z + 1) * n) / zones));
            const mean = g.values.slice(from, to).reduce((s, v) => s + v, 0) / (to - from);
            const title = `${fmtAt(g, from / n)} to ${fmtAt(g, to / n)}`;
            return (
              <g key={z} {...tipProps({ title, value: `${fmtValue(g, mean)} ${unit(g)}` })}>
                <rect className="tip-hit tip-band" x={(z * 100) / zones} y={0} width={100 / zones} height={100} />
              </g>
            );
          })}
        </svg>
      </div>
      <div className="label mt-1 flex justify-between pl-10 !text-[0.66rem]" aria-hidden="true">
        <span>0</span>
        <span>{fmtAt(g, 0.5)}</span>
        <span>{fmtAt(g, 1)}</span>
      </div>
    </figure>
  );
}

/** Route map and marquee graph for a card in the log. Renders nothing for a session that has neither. */
export function SessionTrace({ trace, sport }: { trace: ActivityTrace | null | undefined; sport: SportBucket }) {
  if (!trace || (!trace.route && !trace.graph)) return null;
  const { route, graph } = trace;
  return (
    <div className={`mt-5 grid gap-5 ${route && graph ? "sm:grid-cols-[15rem_minmax(0,1fr)]" : ""}`}>
      {route ? (
        <figure className="flex min-w-0 flex-col">
          <figcaption className="label flex items-center gap-1.5 !text-ink">
            <Map aria-hidden="true" className="ico !h-3.5 !w-3.5" />
            Route
          </figcaption>
          <div className="mt-2 max-w-md">
            <RouteMap route={route} sport={sport} />
          </div>
        </figure>
      ) : null}
      {graph ? <MarqueeGraph g={graph} sport={sport} /> : null}
    </div>
  );
}
