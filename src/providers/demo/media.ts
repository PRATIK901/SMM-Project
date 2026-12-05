/**
 * Pictures for demo messages: author avatars and post photos/videos, drawn
 * as small SVGs from a seed so they never come from a network. The colours
 * are demo content (derived from the seed), not part of the app's brand.
 */

const NAME_PATTERN =
  /^(avatar|photo|video)-([a-z0-9]{1,16})(?:-([A-Z]{1,2}))?\.svg$/;

function hue(seed: string, offset = 0) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return (h + offset) % 360;
}

/** The SVG for a demo media file name, or null if the name isn't one. */
export function demoMediaSvg(name: string): string | null {
  const match = NAME_PATTERN.exec(name);
  if (!match) return null;
  const [, kind, seed, letters] = match;
  const a = `hsl(${hue(seed!)} 55% 55%)`;
  const b = `hsl(${hue(seed!, 60)} 60% 40%)`;
  if (kind === "avatar") {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><rect width="64" height="64" fill="${a}"/><text x="32" y="40" font-family="sans-serif" font-size="24" text-anchor="middle" fill="white">${letters ?? "U"}</text></svg>`;
  }
  const play =
    kind === "video"
      ? `<circle cx="160" cy="100" r="32" fill="rgba(0,0,0,0.45)"/><path d="M150 84 L176 100 L150 116 Z" fill="white"/>`
      : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200" width="320" height="200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="320" height="200" fill="url(#g)"/><circle cx="${40 + (hue(seed!) % 200)}" cy="70" r="28" fill="rgba(255,255,255,0.35)"/><path d="M0 200 L110 110 L180 170 L240 120 L320 200 Z" fill="rgba(0,0,0,0.2)"/>${play}</svg>`;
}
