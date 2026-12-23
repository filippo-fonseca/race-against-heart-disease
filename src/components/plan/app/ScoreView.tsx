"use client";

import type { ReactNode } from "react";
import { useDayLinks } from "./bits";

/** The Filippo Score page. Rendered on the server; only its links to days need the app. */
export function ScoreView({ children }: { children: ReactNode }) {
  return <div onClick={useDayLinks()}>{children}</div>;
}
