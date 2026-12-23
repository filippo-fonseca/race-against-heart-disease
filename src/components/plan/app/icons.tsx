import { Bike, Dumbbell, Footprints, Waves, type LucideIcon } from "lucide-react";
import type { SportBucket } from "@/lib/training/types";
import { SportPill } from "../../training/SportPill";

export const SPORT_ICON: Record<SportBucket, LucideIcon> = { swim: Waves, bike: Bike, run: Footprints, strength: Dumbbell };

export function SportIcon({ sport, className = "h-4 w-4", style }: { sport: SportBucket; className?: string; style?: React.CSSProperties }) {
  const Icon = SPORT_ICON[sport];
  return <Icon aria-hidden="true" className={`shrink-0 ${className}`} style={style} />;
}

/** The log's sport pill, with the sport's icon in it. */
export function SportTag({ sport, className }: { sport: SportBucket; className?: string }) {
  return <SportPill sport={sport} className={className} icon={<SportIcon sport={sport} className="h-3 w-3" />} />;
}
