import { SocialIcon } from "../Socials";

/** Strava brand orange. */
export const STRAVA_ORANGE = "#FC4C02";

/** "View on Strava" pill (Strava's required wording for links back to an activity). */
export function StravaLink({ id, name }: { id: string; name: string }) {
  return (
    <a
      href={`https://www.strava.com/activities/${id}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`View ${name} on Strava`}
      title="View on Strava"
      className="mt-[0.2rem] inline-flex h-7 w-7 shrink-0 items-center justify-center gap-1.5 rounded-full font-mono text-[0.64rem] font-bold uppercase tracking-[0.1em] text-white sm:w-auto sm:px-2.5 transition-[filter,transform] hover:brightness-110 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FC4C02]"
      style={{ backgroundColor: STRAVA_ORANGE }}
    >
      <SocialIcon kind="strava" className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">View on Strava</span>
    </a>
  );
}
