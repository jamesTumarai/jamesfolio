import { create } from 'zustand';
import i18n, { ensureLocale, LOCALE_KEY, type Locale } from '@/i18n';
import { readPref, writePref } from '@/lib/safeStorage';
import { setNumbersMasked } from '@/lib/maskState';
import type { OptionMode } from '@/domain/options';

export type Theme = 'light' | 'dark' | 'system';
export type Accent = 'emerald' | 'blue' | 'violet' | 'amber' | 'rose';
export type DashMode = 'pro' | 'simple';

export const ACCENTS: readonly Accent[] = ['emerald', 'blue', 'violet', 'amber', 'rose'];

const THEME_KEY = 'emidnote.theme';
const MASK_KEY = 'emidnote.mask';
const ACCENT_KEY = 'emidnote.accent';
const DASH_MODE_KEY = 'emidnote.dashMode';
const OPTION_MODE_KEY = 'emidnote.optionMode';

interface PrefsState {
  theme: Theme;
  locale: Locale;
  /** M8: blur amounts for screen sharing (spec §9.2). Kept across reloads: forgetting it on is the safe side. */
  mask: boolean;
  accent: Accent;
  dashMode: DashMode;
  /** How US options contracts are shown across Dashboard, Holdings & tools: group | exclude | all | only. */
  optionMode: OptionMode;
  setTheme(theme: Theme): void;
  setLocale(locale: Locale): void;
  setMask(mask: boolean): void;
  setAccent(accent: Accent): void;
  setDashMode(mode: DashMode): void;
  setOptionMode(mode: OptionMode): void;
}

function applyMask(mask: boolean): void {
  setNumbersMasked(mask);
  if (typeof document === 'undefined') return;
  if (mask) document.documentElement.dataset.mask = 'on';
  else delete document.documentElement.dataset.mask;
}

function systemDark(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
}

function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return;
  const dark = theme === 'dark' || (theme === 'system' && systemDark());
  document.documentElement.classList.toggle('dark', dark);
}

function applyAccent(accent: Accent): void {
  if (typeof document === 'undefined') return;
  for (const a of ACCENTS) document.documentElement.classList.remove(`accent-${a}`);
  if (accent !== 'emerald') document.documentElement.classList.add(`accent-${accent}`);
}

export const usePrefs = create<PrefsState>((set) => ({
  theme: readPref<Theme>(THEME_KEY, 'system'),
  locale: readPref<Locale>(LOCALE_KEY, 'th'),
  mask: readPref<boolean>(MASK_KEY, false) === true,
  accent: readPref<Accent>(ACCENT_KEY, 'emerald'),
  dashMode: readPref<DashMode>(DASH_MODE_KEY, 'pro'),
  optionMode: readPref<OptionMode>(OPTION_MODE_KEY, 'group'),
  setMask: (mask) => {
    writePref(MASK_KEY, mask);
    applyMask(mask);
    set({ mask });
  },
  setTheme: (theme) => {
    writePref(THEME_KEY, theme);
    applyTheme(theme);
    set({ theme });
  },
  setLocale: (locale) => {
    writePref(LOCALE_KEY, locale);
    // English is loaded on first use; the labels switch once its strings are in.
    void ensureLocale(locale).then(() => i18n.changeLanguage(locale));
    document.documentElement.lang = locale;
    set({ locale });
  },
  setAccent: (accent) => {
    writePref(ACCENT_KEY, accent);
    applyAccent(accent);
    set({ accent });
  },
  setDashMode: (dashMode) => {
    writePref(DASH_MODE_KEY, dashMode);
    set({ dashMode });
  },
  setOptionMode: (optionMode) => {
    writePref(OPTION_MODE_KEY, optionMode);
    set({ optionMode });
  },
}));

export function initPrefs(): void {
  const { theme, locale, mask, accent } = usePrefs.getState();
  applyTheme(theme);
  applyMask(mask);
  applyAccent(accent);
  document.documentElement.lang = locale;
  if (typeof matchMedia === 'function') {
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(usePrefs.getState().theme));
  }
}
