import { Activity as Pulse, ArrowLeft, Bike, Bot, CalendarHeart, Clock, Flag, HeartPulse, LogOut, MapPin, NotebookPen, Palette, Plug, Ruler, ShieldPlus, Timer, Trophy, User, Utensils, Weight, Zap } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { Tests } from "@/components/plan/Tests";
import { Appearance } from "@/components/plan/settings/Appearance";
import { SettingsForm } from "@/components/plan/settings/SettingsForm";
import { SyncStrava } from "@/components/plan/settings/SyncStrava";
import { Field, inputClass } from "@/components/plan/ui";
import { fmtAgo } from "@/components/training/format";
import { SESSION_DAYS } from "@/lib/admin/session";
import { demoAllowed } from "@/lib/plan/demo";
import { fmtPlanDay, fmtRaceTime } from "@/lib/plan/describe";
import { ageOn } from "@/lib/plan/edit";
import { analyse, benchmarkAt } from "@/lib/plan/metrics";
import { site } from "@/lib/site";
import { RACE_DAY, TRAINING_START } from "@/lib/training/dates";
import { logout } from "../actions";
import { loadSource } from "../source";
import "../../training/training.css";
import "../plan.css";

export const metadata: Metadata = {
  title: "Profile and settings",
  robots: { index: false, follow: false },
};

/** The Strava sync action waits on the sync route, which can take a while. */
export const maxDuration = 60;

type SearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function Fact({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="neo-well min-w-0 px-4 py-3">
      <dt className="label flex items-center gap-1.5">
        <span className="neo-icon">{icon}</span>
        {label}
      </dt>
      <dd className="num mt-1.5 text-[1.25rem] leading-none">{children}</dd>
    </div>
  );
}

function Card({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className="neo-card px-5 py-5 sm:px-6">
      <h2 className="flex items-center gap-2 font-serif text-[1.45rem] leading-none tracking-tight">
        <span className="neo-icon">{icon}</span>
        {title}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

async function Body({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  await connection();
  const demo = first(params.demo) === "1" && demoAllowed();
  const readOnly = demo && first(params.edit) !== "1";
  const { plan, activities, changes, today, stravaError } = await loadSource(demo);
  const s = plan.settings;
  const a = analyse(plan, activities, today);
  const ftp = benchmarkAt(plan.benchmarks, "ftp_w", today);
  const age = ageOn(s.birthDate, today);
  const lastActivity = activities.reduce<string | null>((d, x) => (d === null || x.date > d ? x.date : d), null);
  const lastByClaude = changes.find((c) => c.via === "mcp");
  const planHref = demo ? `/plan?demo=1${readOnly ? "" : "&edit=1"}` : "/plan";

  const input = (name: string, value: string | number | null, rest: React.InputHTMLAttributes<HTMLInputElement> = {}) => <input name={name} defaultValue={value ?? ""} className={inputClass} {...rest} />;
  const number = (name: string, value: number | null, required = false) => input(name, value, { inputMode: "decimal", required });
  const area = (name: string, value: string, rows: number, placeholder?: string) => <textarea name={name} rows={rows} defaultValue={value} placeholder={placeholder} className={inputClass} />;

  return (
    <>
      <header>
        <Link href={planHref} className="neo-act">
          <ArrowLeft aria-hidden="true" />
          My plan
        </Link>
        <h1 className="mt-5 font-serif text-[2rem] leading-none tracking-tight sm:text-[2.6rem]">
          Profile and <em className="text-red">settings</em>
        </h1>
        {demo ? <p className="label mt-3">Made-up data</p> : null}
      </header>

      <section aria-label="You" className="neo-card mt-6 flex flex-wrap items-center gap-x-7 gap-y-5 px-5 py-5 sm:px-7 sm:py-6">
        <Image src={site.author.avatar} alt="" width={192} height={192} priority className="h-20 w-20 rounded-full border-4 border-[var(--press)] object-cover shadow-[var(--raised-small)] sm:h-24 sm:w-24" />
        <div className="min-w-0 flex-1 basis-48">
          <p className="font-serif text-[1.8rem] leading-tight tracking-tight">{s.name || site.author.name}</p>
          <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[1.05rem] text-ink-soft">
            {age !== null ? <span>{age} years old</span> : null}
            {s.home ? (
              <span className="inline-flex items-center gap-1.5">
                <MapPin aria-hidden="true" className="h-4 w-4 text-red" />
                {s.home}
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1.5">
              <Flag aria-hidden="true" className="h-4 w-4 text-red" />
              {site.race.name}, {site.race.dateLabel}
            </span>
          </p>
        </div>
        <dl className="grid w-full grid-cols-2 gap-3 sm:grid-cols-4">
          <Fact icon={<Trophy />} label="Goal">
            {fmtRaceTime(s.goalSec)}
          </Fact>
          <Fact icon={<Timer />} label="Projected">
            {a.raceDay ? fmtRaceTime(a.raceDay.totalSec) : "No test yet"}
          </Fact>
          <Fact icon={<Weight />} label="Weight">
            {s.weightKg} kg
          </Fact>
          <Fact icon={<Zap />} label="Bike power">
            {ftp ? `${(ftp.value / s.weightKg).toFixed(1)} W/kg` : "No test yet"}
          </Fact>
        </dl>
      </section>

      <p className="mt-5 text-[1.05rem] text-ink-soft">Claude, and any other bot you gave your plan key to, can read all of this and update it when you ask. Leave empty anything you don&apos;t want them to use.</p>

      <div className="mt-5 grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-2">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
          <SettingsForm title="About you" icon={<User />} readOnly={readOnly}>
            <Field label="Name" icon={<User />}>
              {input("name", s.name, { maxLength: 80, placeholder: site.author.name, autoComplete: "name" })}
            </Field>
            <Field label="Birthday" icon={<CalendarHeart />}>
              {input("birthDate", s.birthDate, { type: "date", max: TRAINING_START })}
            </Field>
            <Field label="Home base" icon={<MapPin />} className="col-span-2">
              {input("home", s.home, { maxLength: 120, placeholder: "Where you live and train" })}
            </Field>
            <Field label="Anything else" icon={<NotebookPen />} className="col-span-2">
              {area("about", s.about, 3, "Class schedule, travel, what keeps you going")}
            </Field>
          </SettingsForm>

          <SettingsForm title="Race and goal" icon={<Trophy />} note="The aero bar day changes your projected bike split. Leave it empty if you have none planned." readOnly={readOnly}>
            <Field label="Goal finish" icon={<Timer />} hint="h:mm">
              {input("goal", fmtRaceTime(s.goalSec), { required: true })}
            </Field>
            <Field label="Aero bars from" icon={<Bike />}>
              {input("aeroBarsFrom", s.aeroBarsFrom, { type: "date", min: TRAINING_START, max: RACE_DAY })}
            </Field>
            <Field label="Time zone" icon={<Clock />} hint="decides which day is today" className="col-span-2">
              {input("timeZone", s.timeZone, { required: true, list: "time-zones" })}
              <datalist id="time-zones">
                {Intl.supportedValuesOf("timeZone").map((z) => (
                  <option key={z} value={z} />
                ))}
              </datalist>
            </Field>
          </SettingsForm>

          <SettingsForm title="Rules for every week" icon={<NotebookPen />} note="Your zones and standing notes, one per line. They also show under Charts." readOnly={readOnly}>
            <Field label="Standing notes" className="col-span-2">
              {area("reference", s.reference, 9)}
            </Field>
          </SettingsForm>

          <Card title="Test results" icon={<Zap />}>
            <Tests benchmarks={plan.benchmarks} today={today} readOnly={readOnly} />
          </Card>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
          <SettingsForm title="Body and heart" icon={<HeartPulse />} note="Weight feeds the projected finish. The threshold heart rates feed your training load." readOnly={readOnly}>
            <Field label="Weight" icon={<Weight />} hint="kg">
              {number("weightKg", s.weightKg, true)}
            </Field>
            <Field label="Height" icon={<Ruler />} hint="cm">
              {number("heightCm", s.heightCm)}
            </Field>
            <Field label="Resting" icon={<HeartPulse />} hint="bpm">
              {number("restingHr", s.restingHr)}
            </Field>
            <Field label="Highest" icon={<HeartPulse />} hint="bpm">
              {number("maxHr", s.maxHr)}
            </Field>
            <Field label="Bike threshold" icon={<Bike />} hint="bpm">
              {number("thresholdHrBike", s.thresholdHrBike, true)}
            </Field>
            <Field label="Run threshold" icon={<Pulse />} hint="bpm">
              {number("thresholdHrRun", s.thresholdHrRun, true)}
            </Field>
          </SettingsForm>

          <SettingsForm title="Gear, food and health" icon={<ShieldPlus />} readOnly={readOnly}>
            <Field label="Gear" icon={<Bike />} className="col-span-2">
              {area("gear", s.gear, 3, "Bike, shoes, wetsuit, watch")}
            </Field>
            <Field label="Food and drink" icon={<Utensils />} className="col-span-2">
              {area("fuel", s.fuel, 3, "What works on long sessions, and what doesn't")}
            </Field>
            <Field label="Health" icon={<ShieldPlus />} className="col-span-2">
              {area("health", s.health, 3, "Injuries, allergies, anything to train around")}
            </Field>
          </SettingsForm>

          <Card title="Connections" icon={<Plug />}>
            <ul className="space-y-4 text-[1.05rem]">
              <li className="flex flex-wrap items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    <span className="neo-icon">
                      <Pulse />
                    </span>
                    Strava
                  </span>
                  <span className="mt-0.5 block text-[0.98rem] text-ink-soft">
                    {stravaError ? "Your activities didn't load. Reload in a minute." : lastActivity ? `Latest activity ${fmtPlanDay(lastActivity)}` : "No activities yet"}
                  </span>
                </span>
                {demo ? null : <SyncStrava />}
              </li>
              <li>
                <span className="flex items-center gap-2">
                  <span className="neo-icon">
                    <Bot />
                  </span>
                  Claude
                </span>
                <span className="mt-0.5 block text-[0.98rem] text-ink-soft">{lastByClaude ? `Last changed your plan ${fmtAgo(lastByClaude.at)}` : "No recent changes to your plan"}</span>
              </li>
            </ul>
          </Card>

          <Card title="Appearance" icon={<Palette />}>
            <Appearance />
            <p className="mt-3 text-[1rem] text-ink-soft">For this browser only.</p>
          </Card>

          <Card title="Sign-in" icon={<LogOut />}>
            <p className="text-[1.05rem] text-ink-soft">You stay signed in on this device until {SESSION_DAYS} days pass without a visit.</p>
            {demo ? null : (
              <form action={logout} className="mt-3">
                <button type="submit" className="neo-act">
                  <LogOut aria-hidden="true" />
                  Sign out
                </button>
              </form>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

export default function SettingsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <SiteHeader current="plan" />
      <div className="training neo px-4 py-6 sm:px-6 sm:py-10">
        <article className="sheet relative mx-auto w-full max-w-[1400px] px-0 py-2 sm:px-8 sm:py-10 lg:px-12 lg:py-12">
          <Suspense fallback={<h1 className="font-serif text-[2rem] leading-none tracking-tight sm:text-[2.6rem]">Profile and settings</h1>}>
            <Body searchParams={searchParams} />
          </Suspense>
        </article>
      </div>
    </>
  );
}
