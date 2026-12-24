"use client";

import { MonitorSmartphone, Moon, Sun } from "lucide-react";
import { setTheme, useThemeChoice, type ThemeChoice } from "@/components/theme";
import { Segmented } from "../app/bits";

const OPTIONS: { value: ThemeChoice; label: string; icon: React.ReactNode }[] = [
  { value: "system", label: "My device", icon: <MonitorSmartphone aria-hidden="true" /> },
  { value: "light", label: "Light", icon: <Sun aria-hidden="true" /> },
  { value: "dark", label: "Dark", icon: <Moon aria-hidden="true" /> },
];

/** Kept in this browser, and shared with the button in the site header. */
export function Appearance() {
  return <Segmented label="Appearance" options={OPTIONS} value={useThemeChoice()} onPick={setTheme} />;
}
