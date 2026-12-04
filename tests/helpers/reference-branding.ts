/**
 * The reference doc's metric tables contain vendor branding that must not
 * appear in our product (CLAUDE.md). These are the ONLY places where
 * src/lib/metrics/catalog.ts differs from the doc. Kept out of src/ so the
 * vendor name never ships in product code.
 */

/** Doc label -> our label. Key and availability are unchanged. */
export const BRANDED_LABELS: Readonly<Record<string, string>> = {
  // Instagram post metric `lifetime.link_in_bio_clicks`.
  "SproutLink Clicks": "Link in Bio Clicks",
};

/** Marker the doc puts before a metric's default formula. */
export const BRANDED_PREFIX = "(Sprout’s default) ";

export function debrandLabel(label: string): string {
  return BRANDED_LABELS[label] ?? label;
}
