import { SocialIcon } from "../Socials";

/** Strava brand orange. */
export const STRAVA_ORANGE = "#FC4C02";

/**
 * "View on Strava" beside an activity: quiet text in Strava's link orange, which
 * underlines itself on hover. Strava's brand guidelines require this wording and
 * a bold, underlined or #FC5200 link (developers.strava.com/guidelines).
 */
export function StravaLink({ id, name }: { id: string; name: string }) {
  return (
    <a
      href={`https://www.strava.com/activities/${id}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`View ${name} on Strava`}
      className="strava-link group/strava inline-flex shrink-0 items-center gap-1 rounded font-serif text-[0.92rem] font-semibold leading-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-current"
    >
      <SocialIcon kind="strava" className="h-3.5 w-3.5 transition-transform duration-200 group-hover/strava:-translate-y-0.5" />
      <span>View on Strava</span>
    </a>
  );
}
