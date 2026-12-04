import { describe, expect, it } from "vitest";

import {
  APP_NAME,
  COLOR_TOKENS,
  brandCssVariables,
  colors,
} from "@/config/brand";

describe("brand config", () => {
  it("has an app name", () => {
    expect(APP_NAME.trim()).not.toBe("");
  });

  it("defines every colour token for light and dark mode", () => {
    for (const token of COLOR_TOKENS) {
      expect(colors.light[token], `light ${token}`).toMatch(/^oklch\(/);
      expect(colors.dark[token], `dark ${token}`).toMatch(/^oklch\(/);
    }
  });

  it("emits a CSS variable per token in :root and .dark", () => {
    const css = brandCssVariables();
    expect(css.startsWith(":root{")).toBe(true);
    expect(css).toContain(".dark{");
    for (const token of COLOR_TOKENS) {
      expect(css).toContain(`--${token}: ${colors.light[token]};`);
      expect(css).toContain(`--${token}: ${colors.dark[token]};`);
    }
  });
});
