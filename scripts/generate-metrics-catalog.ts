/**
 * Writes src/lib/metrics/catalog.ts from the reference doc's per-network
 * metric tables. Run: `npx tsx scripts/generate-metrics-catalog.ts`, then
 * `npx prettier --write src/lib/metrics/catalog.ts`.
 *
 * Everything is copied verbatim EXCEPT the doc's vendor branding, which
 * CLAUDE.md forbids in the product (see BRANDED_LABELS / BRANDED_PREFIX).
 * tests/unit/metrics-catalog.test.ts checks the result against the doc.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";

import {
  DOC_NETWORKS,
  type DocSection,
  parseMetricSections,
  readReferenceDoc,
} from "../tests/helpers/reference-metrics";
import {
  BRANDED_PREFIX,
  debrandLabel,
} from "../tests/helpers/reference-branding";

const sections = parseMetricSections(readReferenceDoc());

const json = (v: unknown) => JSON.stringify(v);

function metricList(section: DocSection | undefined): string {
  if (!section) return "[]";
  const rows = section.rows.map(
    (r) =>
      `{ key: ${json(r.key)}, label: ${json(debrandLabel(r.label))}, availability: ${json(r.availability)} }`,
  );
  return `[\n${rows.join(",\n")}\n]`;
}

function formulaList(section: DocSection | undefined): string {
  if (!section) return "[]";
  const rows = section.formulas.map((line) => {
    const isDefault = line.startsWith(BRANDED_PREFIX);
    const formula = isDefault ? line.slice(BRANDED_PREFIX.length) : line;
    const name = formula.split(" = ")[0].trim();
    return `{ name: ${json(name)}, formula: ${json(formula)}, isDefault: ${isDefault} }`;
  });
  return `[\n${rows.join(",\n")}\n]`;
}

const blocks = Object.entries(DOC_NETWORKS).map(([docName, network]) => {
  const of = (kind: DocSection["kind"]) =>
    sections.find((s) => s.network === docName && s.kind === kind);
  const headings = sections
    .filter((s) => s.network === docName)
    .map((s) => `//   "${s.heading}"`)
    .join("\n");
  return `// Doc sections:\n${headings}
  ${network}: {
    network: "${network}",
    profileMetrics: ${metricList(of("Owned Profile Metrics"))},
    postMetrics: ${metricList(of("Post Metrics"))},
    calculatedProfileMetrics: ${formulaList(of("Calculated Profile Metrics"))},
    calculatedPostMetrics: ${formulaList(of("Calculated Post Metrics"))},
  }`;
});

const file = `/**
 * Metric catalog, per network: every owned-profile metric and post metric with
 * its key, label and availability, plus the calculated metric formulas.
 *
 * GENERATED from docs/reference/sprout-api-documentation.txt
 * ("Metrics and Fields") by scripts/generate-metrics-catalog.ts — do not edit
 * by hand. tests/unit/metrics-catalog.test.ts fails if it drifts from the doc.
 *
 * Copied exactly, with two exceptions so no vendor branding reaches the UI
 * (CLAUDE.md): the vendor-named "link in bio" label is renamed, and the doc's
 * vendor "default" marker before a formula becomes \`isDefault: true\`.
 * See tests/helpers/reference-branding.ts.
 *
 * Notes kept from the doc as-is:
 * - Some networks list the same key twice under different labels.
 * - "Pinterest: Calculated Post Metrics" is derived from owned profile metrics.
 * - Facebook impressions metrics were deprecated by Meta on 2025-11-15; from
 *   2025-01-01 the doc says impressions represent views.
 */
import type { Network } from "@/generated/prisma/enums";

export type MetricAvailability =
  | "General Availability"
  | "Premium Analytics Required";

export interface MetricDefinition {
  /** Exact metric key, e.g. "lifetime.impressions". */
  key: string;
  label: string;
  availability: MetricAvailability;
}

export interface CalculatedMetric {
  /** Left-hand side of the formula, e.g. "Engagement Rate (per Follower)". */
  name: string;
  /** The formula line exactly as in the doc, minus its "default" marker. */
  formula: string;
  /** The doc marks this as the default definition of the metric. */
  isDefault: boolean;
}

export interface NetworkMetricCatalog {
  network: Network;
  profileMetrics: readonly MetricDefinition[];
  postMetrics: readonly MetricDefinition[];
  calculatedProfileMetrics: readonly CalculatedMetric[];
  calculatedPostMetrics: readonly CalculatedMetric[];
}

/** Networks the doc defines metrics for. Others have no metrics yet. */
export const METRIC_CATALOG = {
${blocks.join(",\n\n")},
} as const satisfies Partial<Record<Network, NetworkMetricCatalog>>;

export type MetricsNetwork = keyof typeof METRIC_CATALOG;

export function getMetricCatalog(
  network: Network,
): NetworkMetricCatalog | undefined {
  return (METRIC_CATALOG as Partial<Record<Network, NetworkMetricCatalog>>)[
    network
  ];
}
`;

const out = path.join(process.cwd(), "src/lib/metrics/catalog.ts");
writeFileSync(out, file, "utf8");
console.log(`Wrote ${out} (${sections.length} doc sections)`);
