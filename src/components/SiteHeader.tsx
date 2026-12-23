import { Activity, CalendarDays, HandHeart, Mail } from "lucide-react";
import Link from "next/link";
import { Mark } from "./marks";
import { NavName } from "./NavName";
import { SocialIcon } from "./Socials";
import { ThemeSwitch } from "./ThemeSwitch";
import { site } from "@/lib/site";

/** "admin" renders the bar with no active tab; "plan" adds his private plan tab, shown nowhere else. */
type Current = "letter" | "training" | "admin" | "plan";

/**
 * Content width of each page's sheet, so the bar lines up with the page below
 * it: the letter is 960px, the training log and admin are 1200px,
 * the plan 1400px so a week of columns fits.
 */
const WIDTH: Record<Current, string> = {
  letter: "max-w-[960px]",
  training: "max-w-[1200px]",
  admin: "max-w-[1200px]",
  plan: "max-w-[1400px]",
};

/**
 * Floating, rounded, translucent bar shared by every page. Sticks a little
 * below the top edge, with the same side gutter (px-4 / sm:px-6) and max width
 * as the page's sheet so their edges align.
 */
export function SiteHeader({ current }: { current: Current }) {
  const tab = "pill pill-ghost pill-sm max-sm:!px-2.5 max-[359px]:[&>svg]:hidden";

  // The extra plan tab leaves no room on a phone, so that page drops the letter and Donate there. GitHub is also in every footer.
  const onPhone = current === "plan" ? "max-sm:!hidden" : "";

  return (
    <header className="sticky top-0 z-50 px-4 pt-3 sm:px-6 sm:pt-4">
      <div className={`mx-auto flex h-14 ${WIDTH[current]} items-center justify-between rounded-2xl bg-paper/80 pl-3 pr-2.5 shadow-[var(--shadow-surface)] backdrop-blur-xl sm:pl-4 sm:pr-3`}>
        <Link href="/" className="flex items-center gap-2.5" aria-label={site.name}>
          <Mark className="beat h-8 w-8 text-red" />
          {/* The letter shows the name in its own letterhead, so the bar adds it only after the headline scrolls away. */}
          <NavName name={site.name} revealAfterId={current === "letter" ? "letter-title" : undefined} />
        </Link>

        <nav className="flex items-center gap-1.5 sm:gap-2" aria-label="Site">
          <Link href="/" className={`${tab} ${onPhone}`} aria-current={current === "letter" ? "page" : undefined}>
            <Mail aria-hidden="true" />
            <span className="sm:hidden">Letter</span>
            <span className="hidden sm:inline">The letter</span>
          </Link>
          <Link
            href="/training"
            className={tab}
            aria-current={current === "training" ? "page" : undefined}
          >
            <Activity aria-hidden="true" />
            <span className="sm:hidden">Training</span>
            <span className="hidden sm:inline">Training log</span>
          </Link>
          {current === "plan" ? (
            <Link href="/plan" className={tab} aria-current="page">
              <CalendarDays aria-hidden="true" />
              My plan
            </Link>
          ) : null}
          <a
            href={site.repo}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Source code on GitHub"
            title="Source code on GitHub"
            className="pill pill-ghost pill-sm !px-2 max-sm:!hidden"
          >
            <SocialIcon kind="github" />
          </a>
          <ThemeSwitch />
          <a
            href={site.donateUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`pill pill-red pill-sm ${onPhone}`}
          >
            <HandHeart aria-hidden="true" className="max-sm:hidden" />
            Donate
          </a>
        </nav>
      </div>
    </header>
  );
}
