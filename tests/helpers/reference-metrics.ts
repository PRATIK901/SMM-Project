/**
 * Parses the per-network metric tables out of
 * docs/reference/sprout-api-documentation.txt ("Metrics and Fields" section).
 *
 * Used by tests/unit/metrics-catalog.test.ts to prove that
 * src/lib/metrics/catalog.ts matches the reference doc exactly, and by
 * scripts/generate-metrics-catalog.ts to (re)write that file.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

export const REFERENCE_DOC_PATH = path.join(
  process.cwd(),
  "docs/reference/sprout-api-documentation.txt",
);

/** Network headings used by the doc, mapped to our `Network` enum values. */
export const DOC_NETWORKS = {
  X: "TWITTER",
  Facebook: "FACEBOOK",
  Instagram: "INSTAGRAM",
  LinkedIn: "LINKEDIN",
  YouTube: "YOUTUBE",
  Pinterest: "PINTEREST",
  Threads: "THREADS",
  TikTok: "TIKTOK",
  Bluesky: "BLUESKY",
} as const;

export type DocNetwork = keyof typeof DOC_NETWORKS;

export const SECTION_KINDS = [
  "Owned Profile Metrics",
  "Post Metrics",
  "Calculated Profile Metrics",
  "Calculated Post Metrics",
] as const;

export type SectionKind = (typeof SECTION_KINDS)[number];

export interface DocMetricRow {
  label: string;
  key: string;
  availability: string;
}

export interface DocSection {
  network: DocNetwork;
  kind: SectionKind;
  /** Heading exactly as in the doc, e.g. "X: Owned Profile Metrics". */
  heading: string;
  /** Table rows (metric sections only). */
  rows: DocMetricRow[];
  /** Formula lines exactly as in the doc (calculated sections only). */
  formulas: string[];
}

const HEADING = new RegExp(
  `^(${Object.keys(DOC_NETWORKS).join("|")}): (${SECTION_KINDS.join("|")})$`,
);

export function readReferenceDoc(): string {
  return readFileSync(REFERENCE_DOC_PATH, "utf8");
}

export function parseMetricSections(doc: string): DocSection[] {
  const lines = doc.replace(/\r\n?/g, "\n").split("\n");
  const start = lines.findIndex((l) => l.trim() === "Metrics and Fields");
  if (start < 0) throw new Error('"Metrics and Fields" section not found');

  const sections: DocSection[] = [];
  let current: DocSection | null = null;

  for (const raw of lines.slice(start)) {
    const line = raw.trimEnd();
    const heading = HEADING.exec(line);
    if (heading) {
      current = {
        network: heading[1] as DocNetwork,
        kind: heading[2] as SectionKind,
        heading: line,
        rows: [],
        formulas: [],
      };
      sections.push(current);
      continue;
    }
    if (!current) continue;

    // A bare network name or the next top-level section ends the current one.
    if (line in DOC_NETWORKS || line === "Sprout Tableau Connector") {
      current = null;
      continue;
    }

    if (current.kind.startsWith("Calculated")) {
      if (line.includes(" = ")) current.formulas.push(line.trim());
      continue;
    }

    const cells = line.split("\t");
    if (cells.length === 3 && cells[0] !== "Metric") {
      const [label, key, availability] = cells.map((c) => c.trim());
      current.rows.push({ label, key, availability });
    }
  }

  return sections;
}
