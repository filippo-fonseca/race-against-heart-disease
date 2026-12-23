"use client";

import { Moon, Sun } from "lucide-react";
import { setTheme, useTheme } from "./theme";

/** Light or dark, remembered in this browser. Until it is pressed the site matches the device. */
export function ThemeSwitch() {
  const theme = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
      className="theme-switch grid h-8 w-8 shrink-0 place-items-center rounded-full text-red shadow-[0_0_0_1px_var(--rule)] transition-colors hover:bg-red-fill hover:text-white"
    >
      <Sun aria-hidden="true" className="h-4 w-4" />
      <Moon aria-hidden="true" className="h-4 w-4" />
    </button>
  );
}
