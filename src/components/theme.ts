"use client";

import { useSyncExternalStore } from "react";
import { DARK, THEME_KEY } from "@/lib/theme";

export type Theme = "light" | "dark";
/** "system" follows the device, and is where everyone starts. */
export type ThemeChoice = Theme | "system";

const CHANGED = "themechange";

const shown = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

function chosen(): ThemeChoice {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

/** Shows what is chosen, or what the device asks for when nothing is. */
function apply(choice: ThemeChoice) {
  document.documentElement.dataset.theme = choice === "system" ? (matchMedia(DARK).matches ? "dark" : "light") : choice;
  window.dispatchEvent(new Event(CHANGED));
}

export function setTheme(choice: ThemeChoice) {
  try {
    if (choice === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, choice);
  } catch {
    // Storage is blocked: it holds until the page is reloaded.
  }
  apply(choice);
}

function subscribe(onChange: () => void) {
  const device = matchMedia(DARK);
  const onDevice = () => {
    if (chosen() === "system") apply("system");
  };
  // Another tab changed it.
  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_KEY) apply(chosen());
  };
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onStorage);
  device.addEventListener("change", onDevice);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onStorage);
    device.removeEventListener("change", onDevice);
  };
}

/** The mode on screen, for canvases and WebGL. Everything else gets it from the CSS variables. */
export const useTheme = (): Theme => useSyncExternalStore(subscribe, shown, () => "light");

/** What was picked, for a control that offers "Match my device" too. */
export const useThemeChoice = (): ThemeChoice => useSyncExternalStore(subscribe, chosen, () => "system");
