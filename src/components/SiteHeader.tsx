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
  const tab = (active: boolean) =>
    `label whitespace-nowrap !tracking-[0.06em] transition-colors ${
      active ? "!text-ink" : "!text-ink-faint hover:!text-ink"
    }`;

  // The extra plan tab leaves no room on a phone, so that page drops two links there.
  const onPhone = current === "plan" ? "max-sm:hidden" : "";

  return (
    <header className="sticky top-0 z-50 px-4 pt-3 sm:px-6 sm:pt-4">
      <div className={`mx-auto flex h-14 ${WIDTH[current]} items-center justify-between rounded-2xl bg-paper/80 pl-3 pr-2.5 shadow-[var(--shadow-surface)] backdrop-blur-xl sm:pl-4 sm:pr-3`}>
        <Link href="/" className="flex items-center gap-2.5" aria-label={site.name}>
          <Mark className="beat h-8 w-8 text-red" />
          {/* The letter shows the name in its own letterhead, so the bar adds it only after the headline scrolls away. */}
          <NavName name={site.name} revealAfterId={current === "letter" ? "letter-title" : undefined} />
        </Link>

        <nav className="flex items-center gap-3.5 sm:gap-6" aria-label="Site">
          <Link href="/" className={`${tab(current === "letter")} ${onPhone}`} aria-current={current === "letter" ? "page" : undefined}>
            <span className="sm:hidden">Letter</span>
            <span className="hidden sm:inline">The letter</span>
          </Link>
          <Link
            href="/training"
            className={tab(current === "training")}
            aria-current={current === "training" ? "page" : undefined}
          >
            Training log
          </Link>
          {current === "plan" ? (
            <Link href="/plan" className={tab(true)} aria-current="page">
              My plan
            </Link>
          ) : null}
          <a
            href={site.repo}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Source code on GitHub"
            title="Source code on GitHub"
            className={`text-ink-faint transition-colors hover:text-ink ${onPhone}`}
          >
            <SocialIcon kind="github" className="h-5 w-5" />
          </a>
          <ThemeSwitch />
          <a
            href={site.donateUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="pill pill-red !h-8 !px-3.5 !text-[14px]"
          >
            Donate
          </a>
        </nav>
      </div>
    </header>
  );
}
