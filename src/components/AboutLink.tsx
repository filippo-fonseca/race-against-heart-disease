import { ChevronDown } from "lucide-react";

/** The section id the "About me" link jumps to (the postcards section of the letter). */
export const ABOUT_ID = "about";

/** "About me" button next to the author's name; jumps down to the about section. */
export function AboutLink({ className = "" }: { className?: string }) {
  return (
    <a
      href={`#${ABOUT_ID}`}
      className={`pill pill-ghost pill-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red ${className}`}
    >
      About me
      <ChevronDown aria-hidden="true" />
    </a>
  );
}
