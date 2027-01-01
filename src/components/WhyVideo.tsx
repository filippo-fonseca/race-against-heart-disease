import { ArrowUpRight } from "lucide-react";
import { site } from "@/lib/site";
import { youtubeId } from "@/lib/video";
import { YouTubeLite } from "./YouTubeLite";

/**
 * "Why I'm doing this" video on the letter. Renders nothing until
 * `site.video.url` holds a YouTube link (any form: watch, youtu.be, Shorts).
 */
export function WhyVideo({ className = "" }: { className?: string }) {
  const id = youtubeId(site.video.url);
  if (!id) return null;
  return (
    <section className={className} aria-label={site.video.title}>
      <div className="label mb-3 text-center">{site.video.title}</div>
      <YouTubeLite id={id} title={site.video.title} vertical={site.video.vertical} poster={site.video.poster} />
      <div className="mt-4 text-center">
        <a
          href={site.video.url}
          target="_blank"
          rel="noopener noreferrer"
          className="pill pill-ghost pill-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red"
        >
          Watch on YouTube
          <ArrowUpRight aria-hidden="true" />
        </a>
      </div>
    </section>
  );
}
