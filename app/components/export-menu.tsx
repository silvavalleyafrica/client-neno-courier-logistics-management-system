"use client";

import { ChevronDown, Download, FileText } from "lucide-react";
import { useRef, useState } from "react";

type ExportMenuProps = {
  filename: string;
  onExportCSV?: () => void;
  small?: boolean;
};

export function printAsA4PDF(trigger: Element | null) {
  const isModalExport = Boolean(trigger?.closest(".modal-backdrop"));
  if (isModalExport) {
    document.body.classList.add("print-modal-export");
    window.addEventListener(
      "afterprint",
      () => document.body.classList.remove("print-modal-export"),
      { once: true },
    );
  }
  window.print();
}

function csvCell(value: string) {
  const safeValue = /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safeValue.replaceAll('"', '""')}"`;
}

function exportVisibleTables(filename: string) {
  const tables = Array.from(document.querySelectorAll("main table")).filter(
    (table) => table.getClientRects().length > 0,
  );
  if (!tables.length) return false;

  const rows: string[] = [];
  tables.forEach((table, index) => {
    if (tables.length > 1) {
      rows.push(csvCell(table.getAttribute("aria-label") || `Table ${index + 1}`));
    }
    table.querySelectorAll("tr").forEach((row) => {
      const cells = Array.from(row.querySelectorAll("th, td")).map((cell) => {
        const clone = cell.cloneNode(true) as HTMLElement;
        clone
          .querySelectorAll("button, input, select, textarea, svg")
          .forEach((control) => control.remove());
        return csvCell((clone.innerText || clone.textContent || "").trim());
      });
      if (cells.length) rows.push(cells.join(","));
    });
    if (index < tables.length - 1) rows.push("");
  });

  const blob = new Blob(["\uFEFF", rows.join("\r\n")], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  const safeFilename = filename.trim().replace(/[^a-z0-9._-]+/gi, "-");
  link.download = `${safeFilename || "export"}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export default function ExportMenu({
  filename,
  onExportCSV,
  small = false,
}: ExportMenuProps) {
  const menuRef = useRef<HTMLDetailsElement>(null);
  const [feedback, setFeedback] = useState("");

  function closeMenu() {
    if (menuRef.current) menuRef.current.open = false;
  }

  function exportCSV() {
    closeMenu();
    if (onExportCSV) {
      onExportCSV();
      return;
    }
    if (!exportVisibleTables(filename)) {
      setFeedback("No visible table data is available to export.");
      return;
    }
    setFeedback("CSV file downloaded.");
  }

  function exportPDF() {
    closeMenu();
    printAsA4PDF(menuRef.current);
  }

  return (
    <div className="export-menu-wrap">
      <details className="export-menu" ref={menuRef}>
        <summary
          className={`button button-outline export-menu-trigger${small ? " button-small" : ""}`}
          aria-label="Export report"
        >
          <Download size={15} /> Export <ChevronDown size={14} />
        </summary>
        <div className="export-menu-dropdown" role="menu">
          <button type="button" role="menuitem" onClick={exportPDF}>
            <FileText size={15} />
            <span>
              <strong>PDF (A4)</strong>
              <small>Print or save as PDF</small>
            </span>
          </button>
          <button type="button" role="menuitem" onClick={exportCSV}>
            <Download size={15} />
            <span>
              <strong>CSV</strong>
              <small>Export table data</small>
            </span>
          </button>
        </div>
      </details>
      {feedback && (
        <span
          className={`export-feedback${feedback.startsWith("No visible") ? " error" : ""}`}
          role="status"
          aria-live="polite"
        >
          {feedback}
        </span>
      )}
    </div>
  );
}
