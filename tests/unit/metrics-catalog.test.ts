import { describe, expect, it } from "vitest";

import { METRIC_CATALOG } from "@/lib/metrics/catalog";

import { BRANDED_LABELS, BRANDED_PREFIX } from "../helpers/reference-branding";
import {
  DOC_NETWORKS,
  type DocSection,
  parseMetricSections,
  readReferenceDoc,
} from "../helpers/reference-metrics";

const sections = parseMetricSections(readReferenceDoc());

function section(docName: string, kind: DocSection["kind"]) {
  return sections.find((s) => s.network === docName && s.kind === kind);
}

describe("metric catalog matches the reference doc", () => {
  it("parses every network's metric sections from the doc", () => {
    // 9 networks; Pinterest has no calculated profile section, Bluesky has
    // post sections only.
    expect(sections).toHaveLength(33);
    expect(Object.keys(METRIC_CATALOG).sort()).toEqual(
      Object.values(DOC_NETWORKS).sort(),
    );
  });

  for (const [docName, network] of Object.entries(DOC_NETWORKS)) {
    const entry = METRIC_CATALOG[network];

    it(`${docName}: metrics are copied exactly (key, label, availability, order)`, () => {
      for (const [kind, actual] of [
        ["Owned Profile Metrics", entry.profileMetrics],
        ["Post Metrics", entry.postMetrics],
      ] as const) {
        const expected = (section(docName, kind)?.rows ?? []).map((r) => ({
          key: r.key,
          label: BRANDED_LABELS[r.label] ?? r.label,
          availability: r.availability,
        }));
        expect(actual, `${docName}: ${kind}`).toEqual(expected);
      }
    });

    it(`${docName}: calculated formulas are copied exactly`, () => {
      for (const [kind, actual] of [
        ["Calculated Profile Metrics", entry.calculatedProfileMetrics],
        ["Calculated Post Metrics", entry.calculatedPostMetrics],
      ] as const) {
        const expected = section(docName, kind)?.formulas ?? [];
        const rebuilt = actual.map(
          (f) => (f.isDefault ? BRANDED_PREFIX : "") + f.formula,
        );
        expect(rebuilt, `${docName}: ${kind}`).toEqual(expected);
      }
    });
  }

  it("only uses the doc's two availability values", () => {
    for (const entry of Object.values(METRIC_CATALOG)) {
      for (const m of [...entry.profileMetrics, ...entry.postMetrics]) {
        expect([
          "General Availability",
          "Premium Analytics Required",
        ]).toContain(m.availability);
      }
    }
  });

  it("contains no vendor branding", () => {
    const text = JSON.stringify(METRIC_CATALOG);
    expect(text).not.toMatch(/sprout/i);
  });

  it("post metric keys are lifetime.* except the doc's video_length", () => {
    for (const entry of Object.values(METRIC_CATALOG)) {
      for (const m of entry.postMetrics) {
        if (m.key !== "video_length") expect(m.key).toMatch(/^lifetime\./);
      }
    }
  });
});
