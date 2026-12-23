import { CalendarDays, ChevronDown, Flag, List, MapPin, Rotate3d, Stamp } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type CSSProperties } from "react";
import { Mark } from "@/components/marks";
import { Disclaimer } from "@/components/Disclaimer";
import { SocialIcon } from "@/components/Socials";
import { SiteHeader } from "@/components/SiteHeader";
import { ChartRail } from "@/components/training/ChartRail";
import { ChartTips } from "@/components/training/ChartTips";
import { DayJump } from "@/components/training/DayJump";
import { Log } from "@/components/training/Log";
import { Month, monthShown } from "@/components/training/Month";
import { Numerals } from "@/components/training/Numerals";
import { ScrollSpy } from "@/components/training/ScrollSpy";
import { FEED_PAGE_WEEKS, buildFeed, buildWeekSlots, dayLinks, feedWeeksShown, minutesByDate } from "@/components/training/model";
import { site } from "@/lib/site";
import { summary, weeklyTotals } from "@/lib/training/aggregate";
import {
  RACE_DAY,
  TRAINING_DAYS,
  TRAINING_START,
  TRAINING_WEEKS,
  addDays,
  dayNumber,
  daysBetween,
  daysToRace,
  inWindow,
  todayISO,
  weekNumber,
} from "@/lib/training/dates";
import { loadTraining } from "@/lib/training/load";
import type { Activity } from "@/lib/training/types";
import "./training.css";

export const metadata: Metadata = {
  title: "My training log",
  description: `Every swim, ride, run and lift on the way to ${site.race.name}, synced from Strava, with the charts that add it up.`,
};

const step = (i: number) => ({ "--i": i }) as CSSProperties;

const VIEWS = [
  { id: "weeks", label: "By week", icon: List },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
] as const;

type SearchParams = Record<string, string | string[] | undefined>;

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/**
 * Real data from Supabase (cached, tagged; see lib/training/load.ts). The
 * deterministic fixtures are reachable only with `?mock=1` outside production.
 */
async function loadSource(useMock: boolean): Promise<{ activities: Activity[]; today: string }> {
  if (useMock && process.env.NODE_ENV !== "production") {
    const mock = await import("@/lib/training/mock");
    return { activities: mock.mockActivities(), today: mock.MOCK_TODAY };
  }
  // Today's date is request-time data; tell the prerenderer so before reading the clock.
  await connection();
  const data = await loadTraining();
  return { activities: data.activities, today: todayISO() };
}

/** "Day 8 of 154", clamped to the window. */
function dayLabel(today: string): string {
  if (today < TRAINING_START) return "Day 1 is Nov 2";
  return `Day ${Math.min(dayNumber(today), TRAINING_DAYS)} of ${TRAINING_DAYS}`;
}

function Header({ today }: { today: string | null }) {
  return (
    <>
      {/* Same blurred glow as the letter's hero, shorter. */}
      <div aria-hidden="true" className="hero-aura hero-aura--compact">
        <span className="hero-aura-blob hero-aura-cool" />
        <span className="hero-aura-blob hero-aura-red" />
        <span className="hero-aura-blob hero-aura-warm" />
      </div>
      <header className="rise flex flex-col items-center gap-3 text-center" style={step(0)}>
        <h1 className="flex items-center justify-center gap-3 font-serif text-[2.2rem] leading-none tracking-tight sm:text-[2.8rem]">
          <Mark className="h-8 w-8 text-red sm:h-9 sm:w-9" />
          <span>
            My <em className="text-red">training log</em>
          </span>
        </h1>
        <Image
          src="/ironman-703-texas.png"
          alt={site.race.name}
          width={964}
          height={415}
          className="dark:brightness-110 mt-2 h-14 w-auto sm:h-20"
          priority
        />
        <div className="label flex flex-wrap justify-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <MapPin aria-hidden="true" className="ico" />
            {site.race.city}, {site.race.stateAbbr}
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <CalendarDays aria-hidden="true" className="ico" />
            {site.race.dateLabel}
          </span>
          {today ? (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap !text-ink">
              <Flag aria-hidden="true" className="ico" />
              {dayLabel(today)}
            </span>
          ) : null}
        </div>
        <Link
          href="/training/3d"
          className="pill pill-ghost mt-1 !h-10 !px-4"
        >
          <Rotate3d aria-hidden="true" />
          See every day in 3D
        </Link>
      </header>
      <div className="rise mt-6 h-px w-full bg-red" style={step(1)} />
    </>
  );
}

async function Body({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const useMock = first(params.mock) === "1";
  const { activities: all, today } = await loadSource(useMock);

  // Retroactive only: what Strava logged inside the window, through today.
  const activities = all.filter((a) => inWindow(a.date) && a.date <= today);
  const currentWeek = weekNumber(today);
  const slots = buildWeekSlots(weeklyTotals(activities, { from: TRAINING_START, to: RACE_DAY }));
  const weeks = buildFeed(activities);
  // The feed renders the newest weeks first and grows a page at a time via ?weeks=N.
  const shown = feedWeeksShown(first(params.weeks), weeks.length);
  const hrefFor = (n: number) => {
    const q = new URLSearchParams();
    if (useMock) q.set("mock", "1");
    if (n > FEED_PAGE_WEEKS) q.set("weeks", String(n));
    const qs = q.toString();
    return qs ? `/training?${qs}` : "/training";
  };
  const links = dayLinks(weeks, shown, hrefFor);
  const view = first(params.view) === "calendar" ? "calendar" : "weeks";
  const monthHref = (month?: string) => {
    const q = new URLSearchParams({ view: "calendar" });
    if (month) q.set("month", month);
    if (useMock) q.set("mock", "1");
    return `/training?${q}`;
  };
  const totals = summary(activities, TRAINING_START, today);

  return (
    <>
      <Header today={today} />

      <div className="mt-10">
        <Numerals summary={totals} daysToRace={Math.max(0, daysToRace(today))} />
      </div>

      <div className="mt-12 grid grid-cols-[minmax(0,1fr)] gap-12 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-16">
        <div className="lg:order-last">
          {/* Keyed by view: the week being read is written into its marks, and only the list has one. */}
          <ChartRail
            key={view}
            cal={{
              start: TRAINING_START,
              raceDay: RACE_DAY,
              today,
              totalWeeks: TRAINING_WEEKS,
              totalDays: TRAINING_DAYS - 1,
              currentWeek,
              addDays,
              daysBetween,
              weekNumberOf: weekNumber,
            }}
            minutes={minutesByDate(activities)}
            links={links}
            slots={slots}
            activities={activities}
          />
        </div>
        <div id="training-log">
          {weeks.length > 0 ? (
            <nav className="mb-6 flex gap-2" aria-label="How to show the log">
              {VIEWS.map((v) => (
                <Link
                  key={v.id}
                  href={v.id === "calendar" ? monthHref() : hrefFor(FEED_PAGE_WEEKS)}
                  scroll={false}
                  aria-current={v.id === view ? "page" : undefined}
                  className={`pill !h-10 !px-4 ${v.id === view ? "pill-red" : "pill-ghost"}`}
                >
                  <v.icon aria-hidden="true" />
                  {v.label}
                </Link>
              ))}
            </nav>
          ) : null}
          {weeks.length > 0 && view === "calendar" ? (
            <Month month={monthShown(first(params.month), today)} activities={activities} today={today} links={links} hrefFor={monthHref} />
          ) : weeks.length > 0 ? (
            <>
              <Log weeks={weeks.slice(0, shown)} today={today} />
              {shown < weeks.length ? (
                <div className="mt-12 flex flex-col items-center gap-2">
                  <Link
                    href={hrefFor(Math.min(weeks.length, shown + FEED_PAGE_WEEKS))}
                    scroll={false}
                    className="pill pill-ghost"
                  >
                    <ChevronDown aria-hidden="true" />
                    Show earlier weeks
                  </Link>
                  <span className="label">
                    {weeks.length - shown} more {weeks.length - shown === 1 ? "week" : "weeks"}
                  </span>
                </div>
              ) : null}
            </>
          ) : (
            <p className="rise font-serif text-[1.15rem] text-ink-soft" style={step(4)}>
              {today < TRAINING_START
                ? "Day one is November 2. The first session shows up here as soon as it hits Strava."
                : "Nothing logged yet. The first session shows up here as soon as it hits Strava."}
            </p>
          )}
        </div>
      </div>

      <ScrollSpy key={view} rootId="training-root" />
      <DayJump rootId="training-root" />
      <ChartTips />
    </>
  );
}

export default function TrainingPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <SiteHeader current="training" />
      <div id="training-root" className="training px-4 py-6 sm:px-6 sm:py-10">
        <article className="sheet relative mx-auto w-full max-w-[1200px] px-0 py-4 sm:px-12 sm:py-14 lg:px-16 lg:py-16">
          <Suspense fallback={<Header today={null} />}>
            <Body searchParams={searchParams} />
          </Suspense>
          <Disclaimer className="mt-16" />
          <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-5">
            <span className="label inline-flex items-center gap-2">
              <Stamp aria-hidden="true" className="ico" />
              Postmarked {site.race.city}, {site.race.stateAbbr} · {site.race.postmarkDate}
            </span>
            <a
              href={site.repo}
              target="_blank"
              rel="noopener noreferrer"
              className="pill pill-ghost pill-sm"
            >
              <SocialIcon kind="github" />
              Source on GitHub
            </a>
          </footer>
        </article>
      </div>
    </>
  );
}
