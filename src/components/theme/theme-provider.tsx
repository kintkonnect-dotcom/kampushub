"use client";

import * as React from "react";

export type AppTheme = "current" | "rainbow" | "green" | "white" | "black";

const STORAGE_KEY = "kampushub-theme";
const CHANGE_EVENT = "kampushub-theme-change";
const THEMES: AppTheme[] = ["current", "rainbow", "green", "white", "black"];

function readSavedTheme(): AppTheme {
  if (typeof window === "undefined") return "current";

  try {
    const savedTheme = window.localStorage.getItem(STORAGE_KEY);
    return savedTheme && THEMES.includes(savedTheme as AppTheme)
      ? (savedTheme as AppTheme)
      : "current";
  } catch (error) {
    console.error("Could not read saved appearance preference", error);
    return "current";
  }
}

let activeTheme = readSavedTheme();

function subscribeToTheme(listener: () => void) {
  const handleStorage = () => {
    activeTheme = readSavedTheme();
    document.documentElement.dataset.theme = activeTheme;
    listener();
  };
  window.addEventListener("storage", handleStorage);
  window.addEventListener(CHANGE_EVENT, listener);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(CHANGE_EVENT, listener);
  };
}

function getThemeSnapshot() {
  return activeTheme;
}

function getServerThemeSnapshot(): AppTheme {
  return "current";
}

function updateTheme(theme: AppTheme) {
  activeTheme = theme;
  document.documentElement.dataset.theme = theme;

  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch (error) {
    console.error("Could not save appearance preference", error);
  }

  window.dispatchEvent(new Event(CHANGE_EVENT));
}

interface ThemeContextValue {
  theme: AppTheme;
  setTheme: (theme: AppTheme) => void;
}

const ThemeContext = React.createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = React.useSyncExternalStore(
    subscribeToTheme,
    getThemeSnapshot,
    getServerThemeSnapshot
  );
  const setTheme = React.useCallback((nextTheme: AppTheme) => {
    updateTheme(nextTheme);
  }, []);

  React.useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useAppTheme() {
  const value = React.useContext(ThemeContext);
  if (!value) {
    throw new Error("useAppTheme must be used within ThemeProvider.");
  }
  return value;
}
