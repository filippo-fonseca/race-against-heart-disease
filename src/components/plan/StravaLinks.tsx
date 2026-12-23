"use client";

import { ChevronsDown, Gauge, HeartPulse, RefreshCw, Replace, Route, Timer, Unlink, X } from "lucide-react";
import { useState } from "react";
import { editStravaLinks } from "@/app/plan/actions";
import { fmtDistance, fmtPlanDay, fmtPlanMin } from "@/lib/plan/describe";
import { linkedByHand, type LinkEdit } from "@/lib/plan/links";
import { fmtTime, type Recorded } from "@/lib/plan/schedule";
import type { PlanItem } from "@/lib/plan/types";
import { daysBetween } from "@/lib/training/dates";
import { SocialIcon } from "../Socials";
import { fmtMS, sportLabel } from "../training/format";
import { MiniTrace } from "../training/SessionGraph";
import { StatStrip } from "../training/StatStrip";
import { SportTag } from "./app/icons";
import { STRAVA_ORANGE, StravaLink } from "../training/StravaLink";
import { usePlan } from "./app/context";
import { ErrorLine, TextButton, inputClass, useSave } from "./ui";

function pace(a: Recorded): string | null {
  if (a.m < 100) return null;
  if (a.sport === "swim") return `${fmtMS((a.min * 60) / (a.m / 100))} /100m`;
  if (a.sport === "run") return `${fmtMS((a.min * 60) / (a.m / 1000))} /km`;
  return a.sport === "bike" ? `${(a.m / 1000 / (a.min / 60)).toFixed(1)} km/h` : null;
}

const size = (a: Recorded) => [a.m > 0 && a.sport !== "strength" ? fmtDistance(a.sport, a.m) : null, fmtPlanMin(a.min)].filter((s) => s !== null);

/** Rows shown before "Show more". */
const PAGE = 5;
/** Another sport ranks like an activity this many days further away. */
const OTHER_SPORT = 4;

/** Every activity to choose from, the likeliest first: near the session's day, and its sport. */
function Picker({ item, exclude, pending, onPick, onClose }: { item: PlanItem; exclude: string[]; pending: boolean; onPick: (id: string) => void; onClose: () => void }) {
  const { acts, a, items } = usePlan();
  const [query, setQuery] = useState("");
  const [count, setCount] = useState(PAGE);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const away = (x: Recorded) => Math.abs(daysBetween(item.date, x.date)) + (x.sport === item.sport ? 0 : OTHER_SPORT);
  const found = acts
    .filter((x) => !exclude.includes(x.id))
    .filter((x) => {
      const text = `${x.name} ${sportLabel[x.sport]} ${fmtPlanDay(x.date)}`.toLowerCase();
      return words.every((w) => text.includes(w));
    })
    .sort((x, y) => away(x) - away(y) || y.date.localeCompare(x.date) || x.start - y.start);
  return (
    <div className="neo-well mt-3 p-3">
      <input
        type="search"
        aria-label="Find a Strava activity"
        placeholder="Find by name, sport or day"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setCount(PAGE);
        }}
        className={inputClass}
      />
      {found.length ? (
        <ul className="mt-2">
          {found.slice(0, count).map((x) => {
            const holder = items.find((i) => i.id !== item.id && a.links.get(i.id)?.includes(x.id));
            return (
              <li key={x.id} className="border-b border-rule last:border-0">
                <button type="button" disabled={pending} onClick={() => onPick(x.id)} className="strava-pick flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left disabled:opacity-50">
                  <SportTag sport={x.sport} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-serif text-[1.05rem] leading-snug text-ink">{x.name}</span>
                    <span className="num block text-[0.8rem] text-ink-soft">{[fmtPlanDay(x.date), ...size(x)].join(" · ")}</span>
                    {holder ? <span className="block text-[0.92rem] leading-snug text-ink-soft">Linked to {holder.title}{holder.date === x.date ? "" : `, ${fmtPlanDay(holder.date)}`}</span> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-3 px-1 text-[1.02rem] text-ink-soft">{words.length ? "No activity matches that." : "There are no other activities to link."}</p>
      )}
      <div className="mt-2 flex flex-wrap gap-2 px-1">
        {found.length > count ? <TextButton icon={<ChevronsDown />} onClick={() => setCount(count + 2 * PAGE)}>Show more</TextButton> : null}
        <TextButton icon={<X />} onClick={onClose}>Cancel</TextButton>
      </div>
    </div>
  );
}

function LinkedCard({ act, onChange, onRemove, pending }: { act: Recorded; onChange: (() => void) | null; onRemove: () => void; pending: boolean }) {
  const speed = pace(act);
  const stats = [
    act.m > 0 && act.sport !== "strength" ? { label: "Distance", icon: <Route />, value: fmtDistance(act.sport, act.m) } : null,
    { label: "Time", icon: <Timer />, value: fmtPlanMin(act.min) },
    speed ? { label: act.sport === "bike" ? "Speed" : "Pace", icon: <Gauge />, value: speed } : null,
    act.hr ? { label: "Avg heart", icon: <HeartPulse />, value: `${Math.round(act.hr)} bpm` } : null,
  ].filter((s) => s !== null);
  return (
    <div className="neo-well px-4 py-3.5">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-[10px] text-white" style={{ backgroundColor: STRAVA_ORANGE }}>
          <SocialIcon kind="strava" className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-serif text-[1.15rem] leading-snug text-ink [overflow-wrap:anywhere]">{act.name}</p>
          <p className="num mt-0.5 text-[0.8rem] text-ink-soft">
            {fmtPlanDay(act.date)}, {fmtTime(act.start)}
          </p>
        </div>
        <StravaLink id={act.id} name={act.name} />
      </div>
      <StatStrip stats={stats} className="mt-3" />
      {act.trace ? <MiniTrace trace={act.trace} sport={act.sport} /> : null}
      {onChange ? (
        <div className="mt-2 flex flex-wrap gap-2">
          <TextButton icon={<Replace />} disabled={pending} label={`Change ${act.name} for another activity`} onClick={onChange}>
            Change
          </TextButton>
          <TextButton danger icon={<Unlink />} disabled={pending} label={`Unlink ${act.name} from this session`} onClick={onRemove}>
            Unlink
          </TextButton>
        </div>
      ) : null}
    </div>
  );
}

/** The Strava activities behind a session: matched by themselves, and his to change, add to or take off. */
export function StravaLinks({ item, linked }: { item: PlanItem; linked: Recorded[] }) {
  const { readOnly } = usePlan();
  /** The activity being swapped, "" when adding one, null when the list is closed. */
  const [picking, setPicking] = useState<string | null>(null);
  const { error, pending, run } = useSave(() => setPicking(null));
  const edit = (e: LinkEdit) => run(() => editStravaLinks(item.id, item.version, e));
  const byHand = linkedByHand(item);
  const picker = (
    <Picker
      item={item}
      exclude={linked.map((x) => x.id)}
      pending={pending}
      onPick={(id) => edit(picking ? { kind: "swap", from: picking, to: id } : { kind: "add", id })}
      onClose={() => setPicking(null)}
    />
  );
  if (readOnly && linked.length === 0) return null;
  return (
    <section aria-label="Linked Strava activities" className="mt-4">
      {linked.length ? (
        <>
          <p className="label mb-2">{byHand ? "Linked by you" : "Matched automatically"}</p>
          <ul className="space-y-3">
            {linked.map((x) => (
              <li key={x.id}>
                <LinkedCard act={x} pending={pending} onChange={readOnly ? null : () => setPicking(picking === x.id ? null : x.id)} onRemove={() => edit({ kind: "remove", id: x.id })} />
                {picking === x.id ? picker : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {readOnly ? null : (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-expanded={picking === ""}
            onClick={() => setPicking(picking === "" ? null : "")}
            className="neo-act"
          >
            <span style={{ color: STRAVA_ORANGE }}>
              <SocialIcon kind="strava" className="h-3.5 w-3.5" />
            </span>
            {linked.length ? "Add another activity" : "Link a Strava activity"}
          </button>
          {byHand ? (
            <TextButton icon={<RefreshCw />} disabled={pending} onClick={() => edit({ kind: "auto" })}>
              Match automatically again
            </TextButton>
          ) : null}
        </div>
      )}
      {picking === "" ? picker : null}
      <ErrorLine error={error} />
    </section>
  );
}
