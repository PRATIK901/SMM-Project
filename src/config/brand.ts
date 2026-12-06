/**
 * Single source of truth for product branding.
 *
 * Change the app name, colours or logo here and the whole UI follows:
 * - `APP_NAME` is used in page titles and UI copy.
 * - `colors` are injected as CSS custom properties (see `brandCssVariables`)
 *   in the root layout and consumed by Tailwind / shadcn/ui tokens declared in
 *   `src/app/globals.css`.
 * - `LOGO_PATH` points at a file in `public/`.
 *
 * "Socialdesk" is a placeholder name. Colours are a neutral grey palette,
 * except the chart colours: a colour-blind-safe set (Okabe-Ito hues), each
 * at least 4.5:1 against the light and dark backgrounds (charts need 3:1).
 * Values use the OKLCH colour space (the format shadcn/ui uses).
 */

export const APP_NAME = "Socialdesk";

export const APP_DESCRIPTION = "Social media management for teams.";

export const LOGO_PATH = "/brand/logo.svg";

/** Every colour token the UI uses. Keys map 1:1 to `--<key>` CSS variables. */
export const COLOR_TOKENS = [
  "background",
  "foreground",
  "card",
  "card-foreground",
  "popover",
  "popover-foreground",
  "primary",
  "primary-foreground",
  "secondary",
  "secondary-foreground",
  "muted",
  "muted-foreground",
  "accent",
  "accent-foreground",
  "destructive",
  "border",
  "input",
  "ring",
  "chart-1",
  "chart-2",
  "chart-3",
  "chart-4",
  "chart-5",
  "sidebar",
  "sidebar-foreground",
  "sidebar-primary",
  "sidebar-primary-foreground",
  "sidebar-accent",
  "sidebar-accent-foreground",
  "sidebar-border",
  "sidebar-ring",
] as const;

export type ColorToken = (typeof COLOR_TOKENS)[number];
export type Palette = Record<ColorToken, string>;

export const colors: { light: Palette; dark: Palette } = {
  light: {
    background: "oklch(1 0 0)",
    foreground: "oklch(0.145 0 0)",
    card: "oklch(1 0 0)",
    "card-foreground": "oklch(0.145 0 0)",
    popover: "oklch(1 0 0)",
    "popover-foreground": "oklch(0.145 0 0)",
    primary: "oklch(0.205 0 0)",
    "primary-foreground": "oklch(0.985 0 0)",
    secondary: "oklch(0.97 0 0)",
    "secondary-foreground": "oklch(0.205 0 0)",
    muted: "oklch(0.97 0 0)",
    "muted-foreground": "oklch(0.556 0 0)",
    accent: "oklch(0.97 0 0)",
    "accent-foreground": "oklch(0.205 0 0)",
    destructive: "oklch(0.577 0.245 27.325)",
    border: "oklch(0.922 0 0)",
    input: "oklch(0.922 0 0)",
    ring: "oklch(0.708 0 0)",
    "chart-1": "oklch(0.532 0.131 244)",
    "chart-2": "oklch(0.582 0.157 48.5)",
    "chart-3": "oklch(0.532 0.112 165.1)",
    "chart-4": "oklch(0.527 0.137 345.6)",
    "chart-5": "oklch(0.505 0.103 92)",
    sidebar: "oklch(0.985 0 0)",
    "sidebar-foreground": "oklch(0.145 0 0)",
    "sidebar-primary": "oklch(0.205 0 0)",
    "sidebar-primary-foreground": "oklch(0.985 0 0)",
    "sidebar-accent": "oklch(0.97 0 0)",
    "sidebar-accent-foreground": "oklch(0.205 0 0)",
    "sidebar-border": "oklch(0.922 0 0)",
    "sidebar-ring": "oklch(0.708 0 0)",
  },
  dark: {
    background: "oklch(0.145 0 0)",
    foreground: "oklch(0.985 0 0)",
    card: "oklch(0.205 0 0)",
    "card-foreground": "oklch(0.985 0 0)",
    popover: "oklch(0.205 0 0)",
    "popover-foreground": "oklch(0.985 0 0)",
    primary: "oklch(0.922 0 0)",
    "primary-foreground": "oklch(0.205 0 0)",
    secondary: "oklch(0.269 0 0)",
    "secondary-foreground": "oklch(0.985 0 0)",
    muted: "oklch(0.269 0 0)",
    "muted-foreground": "oklch(0.708 0 0)",
    accent: "oklch(0.269 0 0)",
    "accent-foreground": "oklch(0.985 0 0)",
    destructive: "oklch(0.704 0.191 22.216)",
    border: "oklch(1 0 0 / 10%)",
    input: "oklch(1 0 0 / 15%)",
    ring: "oklch(0.556 0 0)",
    "chart-1": "oklch(0.735 0.117 236.2)",
    "chart-2": "oklch(0.753 0.158 76.8)",
    "chart-3": "oklch(0.724 0.133 170.7)",
    "chart-4": "oklch(0.744 0.12 342.3)",
    "chart-5": "oklch(0.902 0.172 105)",
    sidebar: "oklch(0.205 0 0)",
    "sidebar-foreground": "oklch(0.985 0 0)",
    "sidebar-primary": "oklch(0.922 0 0)",
    "sidebar-primary-foreground": "oklch(0.205 0 0)",
    "sidebar-accent": "oklch(0.269 0 0)",
    "sidebar-accent-foreground": "oklch(0.985 0 0)",
    "sidebar-border": "oklch(1 0 0 / 10%)",
    "sidebar-ring": "oklch(0.556 0 0)",
  },
};

function declarations(palette: Palette): string {
  return COLOR_TOKENS.map((token) => `--${token}: ${palette[token]};`).join("");
}

/**
 * Builds the CSS that defines every colour token for light (`:root`) and
 * dark (`.dark`) mode. Rendered once in the root layout.
 */
export function brandCssVariables(): string {
  return `:root{${declarations(colors.light)}}.dark{${declarations(colors.dark)}}`;
}
