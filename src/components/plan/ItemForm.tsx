"use client";

import { Activity, CalendarDays, Clock, Flame, Gauge, ListChecks, Medal, Route, Timer, TriangleAlert, Type } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { saveItem } from "@/app/plan/actions";
import { RACE_DAY, TRAINING_START } from "@/lib/training/dates";
import { SPORTS, type SportBucket } from "@/lib/training/types";
import { distanceForMinutes, minutesForDistance } from "@/lib/plan/edit";
import type { PlanItem } from "@/lib/plan/types";
import { sportLabel } from "../training/format";
import { Segmented } from "./app/bits";
import { SportIcon } from "./app/icons";
import { ErrorLine, Field, FormButtons, TextButton, inputClass, useSave } from "./ui";

const show = (n: number | null) => (n === null ? "" : String(Number(n.toFixed(2))));
/** Swims are written in metres, runs and rides in kilometres. */
const toShown = (sport: SportBucket, m: number | null) => (m === null ? "" : show(sport === "swim" ? m : m / 1000));
const toMetres = (sport: SportBucket, v: string) => {
  const n = Number(v.replace(",", "."));
  return v.trim() === "" || !Number.isFinite(n) ? null : sport === "swim" ? n : n * 1000;
};

const SPORT_OPTIONS = SPORTS.map((s) => ({ value: s, label: sportLabel[s], icon: <SportIcon sport={s} /> }));
const INTENSITY = [
  { value: "easy", label: "Easy" },
  { value: "quality", label: "Quality" },
  { value: "race", label: "Race" },
] as const;

/** One of a few choices as buttons, sent with the form under `name`. */
function Pick<T extends string>({ label, icon, name, options, value, onPick, className }: { label: string; icon: ReactNode; name: string; options: readonly { value: T; label: string; icon?: ReactNode }[]; value: T; onPick: (v: T) => void; className: string }) {
  return (
    <div className={`item-pick min-w-0 ${className}`}>
      <span className="label mb-1 flex items-center gap-1.5">
        <span className="neo-icon">{icon}</span>
        {label}
      </span>
      <Segmented label={label} options={options} value={value} onPick={onPick} />
      <input type="hidden" name={name} value={value} />
    </div>
  );
}

/** Said wherever a session is added, since the log beside it is about what he really did. */
export const PLAN_ONLY = "This only adds to your plan. What you really did comes from Strava.";

/** Add or edit one session. Changing the distance scales the time (and a ride's time its distance) until both are set by hand. */
export function ItemForm({ item, date, startTime = "", onClose }: { item: PlanItem | null; date: string; startTime?: string; onClose: () => void }) {
  const { error, pending, run } = useSave(onClose);
  const [sport, setSport] = useState<SportBucket>(item?.sport ?? "run");
  const [distance, setDistance] = useState(toShown(sport, item?.distanceM ?? null));
  const [minutes, setMinutes] = useState(show(item?.minutes ?? null));
  const [intensity, setIntensity] = useState<PlanItem["intensity"]>(item?.intensity ?? "easy");
  const [byHand, setByHand] = useState({ distance: false, minutes: false });
  const [overrule, setOverrule] = useState(item?.actualDistanceM != null || item?.actualMinutes != null || item?.status != null);
  const was = { sport, distanceM: item?.sport === sport ? item.distanceM : null, minutes: item?.sport === sport ? item.minutes : null };

  const onDistance = (v: string) => {
    setDistance(v);
    setByHand((b) => ({ ...b, distance: true }));
    const m = toMetres(sport, v);
    if (!byHand.minutes && m) setMinutes(show(minutesForDistance(was, m)));
  };
  const onMinutes = (v: string) => {
    setMinutes(v);
    setByHand((b) => ({ ...b, minutes: true }));
    const n = Number(v);
    if (sport === "bike" && !byHand.distance && n > 0) setDistance(toShown(sport, distanceForMinutes(was, n)));
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    run(() => saveItem(item?.id ?? null, item?.version ?? 0, form));
  };
  const unit = sport === "swim" ? "m" : "km";

  return (
    <form onSubmit={submit} className="item-form space-y-5">
      <div className="item-fields grid gap-x-3 gap-y-4">
        <Field label="Title" icon={<Type />} className="col-span-full">
          <input name="title" required maxLength={160} defaultValue={item?.title ?? ""} className={inputClass} />
        </Field>
        <Pick
          label="Sport"
          icon={<Medal />}
          name="sport"
          options={SPORT_OPTIONS}
          value={sport}
          onPick={(v) => {
            if (v === sport) return;
            setSport(v);
            setDistance("");
          }}
          className="col-span-full"
        />
        <Field label="Day" icon={<CalendarDays />}>
          <input name="date" type="date" required min={TRAINING_START} max={RACE_DAY} defaultValue={item?.date ?? date} className={inputClass} />
        </Field>
        <Field label="Start" icon={<Clock />} hint="optional">
          <input name="startTime" type="time" defaultValue={item ? (item.startTime ?? "") : startTime} className={inputClass} />
        </Field>
        {sport === "strength" ? (
          <input type="hidden" name="distance" value="" />
        ) : (
          <Field label="Distance" icon={<Route />} hint={unit}>
            <input name="distance" inputMode="decimal" value={distance} onChange={(e) => onDistance(e.target.value)} className={inputClass} />
          </Field>
        )}
        <Field label="Time" icon={<Timer />} hint="min" className={sport === "strength" ? "item-wide" : ""}>
          <input name="minutes" inputMode="decimal" value={minutes} onChange={(e) => onMinutes(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Pace or power" icon={<Gauge />}>
          <input name="target" maxLength={80} defaultValue={item?.target ?? ""} className={inputClass} />
        </Field>
        <Field label="RPE" icon={<Activity />}>
          <input name="rpe" maxLength={40} defaultValue={item?.rpe ?? ""} className={inputClass} />
        </Field>
        <Pick label="Intensity" icon={<Flame />} name="intensity" options={INTENSITY} value={intensity} onPick={setIntensity} className="item-wide" />
        <Field label="Details" icon={<ListChecks />} hint="one step per line" className="col-span-full">
          <textarea name="details" rows={5} maxLength={6000} defaultValue={item?.details ?? ""} className={inputClass} />
        </Field>
      </div>

      {overrule ? (
        <div className="item-fields grid gap-x-3 gap-y-4 border-t border-rule pt-4">
          <Field label="What happened">
            <select name="status" defaultValue={item?.status ?? ""} className={inputClass}>
              <option value="">Go by Strava</option>
              <option value="done">Done</option>
              <option value="skipped">Skipped</option>
            </select>
          </Field>
          {sport === "strength" ? (
            <input type="hidden" name="actualDistance" value="" />
          ) : (
            <Field label="Really did" hint={unit}>
              <input name="actualDistance" inputMode="decimal" defaultValue={toShown(sport, item?.actualDistanceM ?? null)} className={inputClass} />
            </Field>
          )}
          <Field label="Really took" hint="min">
            <input name="actualMinutes" inputMode="decimal" defaultValue={show(item?.actualMinutes ?? null)} className={inputClass} />
          </Field>
        </div>
      ) : (
        <>
          <input type="hidden" name="status" value="" />
          <input type="hidden" name="actualDistance" value="" />
          <input type="hidden" name="actualMinutes" value="" />
        </>
      )}

      <ErrorLine error={error} />
      <FormButtons pending={pending} onCancel={onClose} save={item ? "Save" : "Add to plan"}>
        {item && !overrule ? <TextButton icon={<TriangleAlert />} onClick={() => setOverrule(true)}>Strava got it wrong</TextButton> : null}
      </FormButtons>
    </form>
  );
}
