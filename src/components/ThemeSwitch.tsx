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
      className="theme-switch pill pill-ghost pill-sm !px-2"
    >
      <Sun aria-hidden="true" />
      <Moon aria-hidden="true" />
    </button>
  );
}
