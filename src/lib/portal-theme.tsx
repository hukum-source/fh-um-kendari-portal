import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

export type ThemeMode = "light" | "dark";

export type AccessibilitySettings = {
  textScale: 100 | 115 | 130;
  highContrast: boolean;
  grayscale: boolean;
  highlightLinks: boolean;
  readableFont: boolean;
  reduceMotion: boolean;
};

export const defaultAccessibilitySettings: AccessibilitySettings = {
  textScale: 100,
  highContrast: false,
  grayscale: false,
  highlightLinks: false,
  readableFont: false,
  reduceMotion: false,
};

const THEME_STORAGE_KEY = "fh-theme";
const A11Y_STORAGE_KEY = "fh-a11y";

type ThemeContextValue = {
  theme: ThemeMode;
  setTheme: (next: ThemeMode) => void;
  toggleTheme: () => void;
};

type AccessibilityContextValue = {
  settings: AccessibilitySettings;
  updateSettings: (patch: Partial<AccessibilitySettings>) => void;
  resetSettings: () => void;
};

const ThemeContext = createContext<ThemeContextValue>({
  theme: "light",
  setTheme: () => {},
  toggleTheme: () => {},
});

const AccessibilityContext = createContext<AccessibilityContextValue>({
  settings: defaultAccessibilitySettings,
  updateSettings: () => {},
  resetSettings: () => {},
});

export function applyThemeToDocument(theme: ThemeMode) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", theme === "dark");
}

export function applyAccessibilityToDocument(settings: AccessibilitySettings) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.style.fontSize = settings.textScale === 100 ? "" : `${settings.textScale}%`;
  root.classList.toggle("a11y-high-contrast", settings.highContrast);
  root.classList.toggle("a11y-grayscale", settings.grayscale);
  root.classList.toggle("a11y-highlight-links", settings.highlightLinks);
  root.classList.toggle("a11y-readable-font", settings.readableFont);
  root.classList.toggle("a11y-reduce-motion", settings.reduceMotion);
}

export { buildWaMeUrl, normalizeWaPhone } from "@/lib/whatsapp";

export function PortalPreferencesProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>("light");
  const [settings, setSettings] = useState<AccessibilitySettings>(defaultAccessibilitySettings);

  useEffect(() => {
    try {
      const storedTheme = localStorage.getItem(THEME_STORAGE_KEY);
      const resolvedTheme: ThemeMode =
        storedTheme === "dark" ||
        (storedTheme !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches)
          ? "dark"
          : "light";
      setThemeState(resolvedTheme);
      applyThemeToDocument(resolvedTheme);
    } catch {
      /* optional */
    }

    try {
      const rawA11y = localStorage.getItem(A11Y_STORAGE_KEY);
      if (rawA11y) {
        const parsed = JSON.parse(rawA11y) as Partial<AccessibilitySettings>;
        const next: AccessibilitySettings = {
          textScale: parsed.textScale === 115 || parsed.textScale === 130 ? parsed.textScale : 100,
          highContrast: Boolean(parsed.highContrast),
          grayscale: Boolean(parsed.grayscale),
          highlightLinks: Boolean(parsed.highlightLinks),
          readableFont: Boolean(parsed.readableFont),
          reduceMotion: Boolean(parsed.reduceMotion),
        };
        setSettings(next);
        applyAccessibilityToDocument(next);
      }
    } catch {
      /* optional */
    }
  }, []);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    applyThemeToDocument(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* optional */
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((current) => {
      const next: ThemeMode = current === "dark" ? "light" : "dark";
      applyThemeToDocument(next);
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        /* optional */
      }
      return next;
    });
  }, []);

  const updateSettings = useCallback((patch: Partial<AccessibilitySettings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch };
      applyAccessibilityToDocument(next);
      try {
        localStorage.setItem(A11Y_STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* optional */
      }
      return next;
    });
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(defaultAccessibilitySettings);
    applyAccessibilityToDocument(defaultAccessibilitySettings);
    try {
      localStorage.removeItem(A11Y_STORAGE_KEY);
    } catch {
      /* optional */
    }
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      <AccessibilityContext.Provider value={{ settings, updateSettings, resetSettings }}>
        {children}
      </AccessibilityContext.Provider>
    </ThemeContext.Provider>
  );
}

export function usePortalTheme() {
  return useContext(ThemeContext);
}

export function usePortalAccessibility() {
  return useContext(AccessibilityContext);
}
