"use client";

import { Palette } from "lucide-react";
import { useAppTheme, type AppTheme } from "@/components/theme/theme-provider";

const THEME_OPTIONS: Array<{ value: AppTheme; label: string }> = [
  { value: "current", label: "Current" },
  { value: "rainbow", label: "Rainbow" },
  { value: "green", label: "Mixed green" },
  { value: "white", label: "White" },
  { value: "black", label: "Black" },
];

export function ThemeSwitcher() {
  const { theme, setTheme } = useAppTheme();

  return (
    <label className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 text-sm text-slate-700">
      <Palette aria-hidden="true" className="h-4 w-4 shrink-0 text-teal-700" />
      <span className="sr-only">Appearance theme</span>
      <select
        aria-label="Appearance theme"
        value={theme}
        onChange={(event) => setTheme(event.target.value as AppTheme)}
        className="max-w-32 cursor-pointer bg-transparent text-sm outline-none"
      >
        {THEME_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
