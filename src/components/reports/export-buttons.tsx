"use client";

import { DownloadIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { exportFileName, toCsv } from "@/lib/analytics/export";
import type { ReportExport } from "@/lib/analytics/reports";

function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

/**
 * jsPDF's built-in fonts cover Latin-1 only: common typographic marks
 * become plain ones and anything else becomes "?".
 */
const LATIN1_UNSUPPORTED = /[^\t\n\r\x20-\xff]/g;

export function pdfText(text: string): string {
  return text
    .replace(/[—–]/g, "-")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/→/g, "->")
    .replace(/…/g, "...")
    .replace(LATIN1_UNSUPPORTED, "?");
}

async function toPdf(report: ReportExport): Promise<Blob> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const margin = 40;
  let y = margin;
  doc.setFontSize(16);
  doc.text(pdfText(report.title), margin, y);
  y += 20;
  doc.setFontSize(9);
  for (const note of report.notes) {
    const lines = doc.splitTextToSize(
      pdfText(note),
      doc.internal.pageSize.getWidth() - margin * 2,
    );
    doc.text(lines, margin, y);
    y += 12 * lines.length;
  }
  for (const table of report.tables) {
    y += 14;
    if (y > doc.internal.pageSize.getHeight() - 80) {
      doc.addPage();
      y = margin;
    }
    doc.setFontSize(11);
    doc.text(pdfText(table.title), margin, y);
    autoTable(doc, {
      startY: y + 6,
      margin: { left: margin, right: margin },
      head: [table.columns.map(pdfText)],
      body: table.rows.map((row) => row.map(pdfText)),
      styles: { fontSize: 8, cellPadding: 3, overflow: "linebreak" },
      headStyles: { fillColor: [38, 38, 38], textColor: 255 },
    });
    y =
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
        ?.finalY ?? y + 20;
  }
  return doc.output("blob");
}

/** "Export CSV" and "Export PDF" for a report. */
export function ExportButtons({
  report,
  period,
}: {
  report: ReportExport;
  period: { start: string; end: string };
}) {
  const [busy, setBusy] = useState(false);
  const name = exportFileName(report.title, period);
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="outline"
        size="sm"
        onClick={() =>
          download(
            new Blob(["﻿", toCsv(report)], {
              type: "text/csv;charset=utf-8",
            }),
            `${name}.csv`,
          )
        }
      >
        <DownloadIcon aria-hidden="true" />
        Export CSV
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            download(await toPdf(report), `${name}.pdf`);
          } catch {
            toast.error("Couldn't create the PDF. Try again.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <DownloadIcon aria-hidden="true" />
        {busy ? "Creating PDF…" : "Export PDF"}
      </Button>
    </div>
  );
}
