import Papa from "papaparse";

export type ExportRow = Record<string, string | number | boolean | null | undefined>;

function stamp() {
  return new Date().toISOString().slice(0, 10);
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** UTF-8 CSV with BOM so Excel opens it with correct encoding. */
export function exportCSV(name: string, rows: ExportRow[]) {
  const csv = Papa.unparse(rows.length ? rows : [{ "No data": "" }]);
  download(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }), `${name}-${stamp()}.csv`);
}

/** Native .xlsx workbook (SheetJS, lazy-loaded). Accepts one or many sheets. */
export async function exportExcel(name: string, sheets: Record<string, ExportRow[]> | ExportRow[]) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  const entries = Array.isArray(sheets) ? [["Data", sheets] as const] : Object.entries(sheets);
  for (const [sheetName, rows] of entries) {
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ "No data": "" }]);
    const keys = Object.keys(rows[0] ?? { "No data": "" });
    ws["!cols"] = keys.map((k) => ({ wch: Math.min(40, Math.max(k.length, ...rows.slice(0, 200).map((r) => String(r[k] ?? "").length)) + 2) }));
    XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  }
  XLSX.writeFile(wb, `${name}-${stamp()}.xlsx`);
}

export function downloadText(filename: string, text: string, type = "text/plain") {
  download(new Blob([text], { type }), filename);
}
